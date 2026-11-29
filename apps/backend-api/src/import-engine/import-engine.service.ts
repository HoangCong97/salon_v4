import { Injectable } from "@nestjs/common";
import { ServiceImportStrategy } from "./strategies/service-import.strategy";
import { StaffImportStrategy } from "./strategies/staff-import.strategy";
import { CustomerImportStrategy } from "./strategies/customer-import.strategy";
import { PayrollImportStrategy } from "./strategies/payroll-import.strategy";
import { InventoryImportStrategy } from "./strategies/inventory-import.strategy";
import { ImportStrategy } from "./interfaces/import-strategy.interface";

@Injectable()
export class ImportEngineService {
  private readonly strategies = new Map<string, ImportStrategy>();

  constructor(
    private readonly serviceImportStrategy: ServiceImportStrategy,
    private readonly staffImportStrategy: StaffImportStrategy,
    private readonly customerImportStrategy: CustomerImportStrategy,
    private readonly payrollImportStrategy: PayrollImportStrategy,
    private readonly inventoryImportStrategy: InventoryImportStrategy,
  ) {
    // Register available strategies
    this.strategies.set("service", serviceImportStrategy);
    this.strategies.set("staff", staffImportStrategy);
    this.strategies.set("customer", customerImportStrategy);
    this.strategies.set("payroll", payrollImportStrategy);
    this.strategies.set("inventory", inventoryImportStrategy);
  }

  /**
   * Retrieves the strategy associated with a specific entity.
   */
  getStrategy(entity: string): ImportStrategy | null {
    return this.strategies.get(entity.toLowerCase().trim()) || null;
  }

  /**
   * Ghép cột trong file với trường dữ liệu của hệ thống theo quy tắc
   * (tên trùng, từ đồng nghĩa tiếng Việt/Anh, chứa nhau). Không gọi dịch vụ AI.
   */
  analyzeMapping(
    fileHeaders: string[],
    targetSchema: Array<{
      field: string;
      label: string;
      type: string;
      required: boolean;
      description?: string;
    }>,
  ): {
    mappings: Array<{
      fileHeader: string;
      targetField: string;
      confidence: number;
    }>;
    unmapped: string[];
  } {
    return this.ruleBasedMatching(fileHeaders, targetSchema);
  }

  /**
   * Ghép cột dựa trên độ giống của chuỗi và danh sách từ đồng nghĩa.
   */
  private ruleBasedMatching(
    fileHeaders: string[],
    targetSchema: Array<{
      field: string;
      label: string;
      type: string;
      required: boolean;
    }>,
  ): {
    mappings: Array<{
      fileHeader: string;
      targetField: string;
      confidence: number;
    }>;
    unmapped: string[];
  } {
    const mappings: Array<{
      fileHeader: string;
      targetField: string;
      confidence: number;
    }> = [];
    const mappedTargets = new Set<string>();
    // Bỏ dấu tiếng Việt trước khi so khớp ("Tên dịch vụ" → "tendichvu")
    const clean = (s: string) =>
      s
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/g, "d")
        .replace(/Đ/g, "D")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");

    // Map common synonyms (Vietnamese)
    const synonyms: Record<string, string[]> = {
      name: [
        "ten",
        "hoten",
        "hovaten",
        "tenkhachhang",
        "hotenkhachhang",
        "khachhang",
        "tennhanvien",
        "tennv",
        "name",
        "fullname",
        "tendichvu",
        "tensanpham",
        "tenhanghoa",
        "dichvu",
        "sanpham",
        "title",
        "nhanvien",
        "staffname",
      ],
      price: ["gia", "giaban", "dongia", "giagoc", "price", "rate"],
      discountPrice: [
        "giakm",
        "giakhuyenmai",
        "giadasautrung",
        "giadasaukhuyenmai",
        "promo",
        "promoprice",
      ],
      discountAmount: [
        "giamgia",
        "mucgiam",
        "tiengiam",
        "chietkhau",
        "discount",
        "deduction",
      ],
      duration: [
        "thoiluong",
        "duration",
        "sophut",
        "phut",
        "thoigian",
        "mins",
        "minutes",
      ],
      categoryName: [
        "nhom",
        "phankhoa",
        "phanloai",
        "nhomdichvu",
        "category",
        "group",
      ],
      email: ["email", "thudientu", "thudientu", "mail"],
      phone: [
        "sodt",
        "sodienthoai",
        "phone",
        "dienthoai",
        "tel",
        "contact",
        "sdt",
        "staffphone",
      ],
      sex: ["gioitinh", "sex", "gender", "phai"],
      baseSalary: [
        "luongcoban",
        "luong",
        "salary",
        "basesalary",
        "mucluong",
        "tienluong",
      ],
      roleName: [
        "chucvu",
        "role",
        "rolename",
        "vitri",
        "chucdanh",
        "nhomquyen",
      ],
      allowance: ["phucap", "trocap", "allowance", "phucapkhac"],
      commissionAmount: [
        "hoahong",
        "commission",
        "tienhoahong",
        "hoahongnhanvien",
      ],
      tipAmount: ["tip", "tientip", "bot", "tienbot", "tips"],
      deductionAmount: ["khautru", "deduction", "truluong", "phat", "tientru"],
      finalSalary: [
        "thucnhan",
        "thuclethuan",
        "luongthucnhan",
        "finalsalary",
        "thucnhanluong",
      ],
      salaryPeriod: [
        "chu-ky-luong",
        "chukyluong",
        "period",
        "thang",
        "salaryperiod",
        "chuky",
      ],
    };

    for (const header of fileHeaders) {
      const cleanedHeader = clean(header);
      if (!cleanedHeader) continue;
      let bestMatchField: string | null = null;
      let highestConfidence = 0;

      for (const target of targetSchema) {
        const fieldKey = target.field;
        const targetLabelClean = clean(target.label || "");
        const targetFieldClean = clean(fieldKey);

        // Exact or direct matches
        if (
          cleanedHeader === targetFieldClean ||
          cleanedHeader === targetLabelClean
        ) {
          bestMatchField = fieldKey;
          highestConfidence = 0.95;
          break;
        }

        // Synonym match
        const list = synonyms[fieldKey] || [];
        if (list.includes(cleanedHeader)) {
          bestMatchField = fieldKey;
          highestConfidence = 0.9;
          break;
        }

        // Substring matching (bỏ qua chuỗi quá ngắn để tránh khớp nhầm)
        const contains = (a: string, b: string) => b.length >= 3 && a.includes(b);
        if (
          highestConfidence < 0.7 &&
          (contains(cleanedHeader, targetFieldClean) ||
            contains(targetFieldClean, cleanedHeader) ||
            contains(cleanedHeader, targetLabelClean) ||
            contains(targetLabelClean, cleanedHeader))
        ) {
          bestMatchField = fieldKey;
          highestConfidence = 0.7;
        }
      }

      if (bestMatchField && !mappedTargets.has(bestMatchField)) {
        mappings.push({
          fileHeader: header,
          targetField: bestMatchField,
          confidence: highestConfidence,
        });
        mappedTargets.add(bestMatchField);
      }
    }

    const unmapped = targetSchema
      .map((t) => t.field)
      .filter((field) => !mappedTargets.has(field));

    return {
      mappings,
      unmapped,
    };
  }
}
