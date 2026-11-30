import { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcryptjs";
import { randomBytes } from "crypto";
import { readFileSync } from "fs";
import { join } from "path";

/**
 * Nạp dữ liệu đã trích xuất bằng extract.py (danh mục, nhân viên, khách hàng + điểm) vào MỘT tenant.
 *
 * Mặc định chỉ CHẠY THỬ (đếm, kiểm tra, không ghi). Thêm --apply để ghi thật.
 * Chạy lại an toàn: chỉ thêm bản ghi chưa có, không ghi đè dữ liệu salon đã sửa.
 *   - Dịch vụ / sản phẩm: khớp theo tên + chi nhánh
 *   - Nhân viên: khớp theo ID đăng nhập
 *   - Khách hàng: khớp theo SĐT (không có SĐT thì theo tên + ngày bắt đầu); điểm chỉ cộng khi tạo mới
 *
 * Cách chạy (trong packages/database, đã export DATABASE_URL + DIRECT_DATABASE_URL):
 *   npx tsx prisma/import-appsheet/load.ts --tenant <uuid> --dir ../../import-data/tiem-toc-17
 *     [--branch-map "CN 2=<branchId>,CN 3=<branchId>"]  # chi nhánh có sẵn mang tên khác
 *     [--include-inactive]                             # nạp cả nhân viên đã nghỉ (tính vào hạn mức gói)
 *     [--ignore-quota]                                 # bỏ qua kiểm tra hạn mức gói
 *     [--allow-remote]                                 # cho phép DB không phải localhost
 *     [--apply]
 */

type Json<T> = T[];
interface Category { name: string; color: string }
interface ServiceRow {
  name: string; branch: string | null; price: number; isActive: boolean;
  category: string; discountAmount: number; additionalPrices: number[]; duration: number;
}
interface ProductRow { name: string; branch: string | null; price: number; isActive: boolean; discountAmount: number }
interface StaffRow {
  loginId: string; name: string; email: string | null; phone: string | null; sex: string | null;
  baseSalary: number; role: string; status: "ACTIVE" | "INACTIVE"; branches: string[];
}
interface CustomerRow { name: string; phone: string | null; points: number; createdAt: string | null }

// Khớp tên + mô tả vai trò chuẩn trong staff.controller.ts; quyền mặc định do backend tự gán
// lần đầu mở trang Nhân sự (vai trò chưa có quyền nào sẽ được điền quyền chuẩn)
const ROLE_DESCRIPTIONS: Record<string, string> = {
  Admin: "Quản trị viên tối cao của salon",
  Manager: "Quản lý chi nhánh",
  Employee: "Kỹ thuật viên / Thợ làm tóc",
};
const FREE_LIMITS = { maxBranches: 1, maxStaff: 5 };

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const flag = (name: string) => process.argv.includes(`--${name}`);

function readJson<T>(dir: string, file: string): Json<T> {
  return JSON.parse(readFileSync(join(dir, file), "utf-8"));
}

async function main() {
  const tenantId = arg("tenant");
  const dir = arg("dir");
  const apply = flag("apply");
  if (!tenantId || !dir) {
    throw new Error("Thiếu tham số: --tenant <uuid> --dir <thư mục dữ liệu>");
  }
  const dbUrl = process.env.DATABASE_URL || "";
  if (!/@(localhost|127\.0\.0\.1)[:/]/.test(dbUrl) && !flag("allow-remote")) {
    throw new Error("DATABASE_URL không phải DB local. Thêm --allow-remote nếu chắc chắn muốn nạp vào DB này.");
  }

  const prisma = new PrismaClient();
  try {
    const tenant = await prisma.tenant.findFirst({
      where: { id: tenantId, deletedAt: null },
      select: { id: true, name: true, plan: { select: { name: true, maxBranches: true, maxStaff: true } } },
    });
    if (!tenant) throw new Error(`Không tìm thấy tenant ${tenantId}`);

    const meta = JSON.parse(readFileSync(join(dir, "meta.json"), "utf-8")) as { source: string; branches: string[] };
    const categories = readJson<Category>(dir, "categories.json");
    const services = readJson<ServiceRow>(dir, "services.json");
    const products = readJson<ProductRow>(dir, "products.json");
    const allStaff = readJson<StaffRow>(dir, "staff.json");
    const staff = flag("include-inactive") ? allStaff : allStaff.filter((s) => s.status === "ACTIVE");
    const customers = readJson<CustomerRow>(dir, "customers.json");

    console.log(`${apply ? "NẠP THẬT" : "CHẠY THỬ (thêm --apply để ghi)"} — ${meta.source} → tenant "${tenant.name}" (${tenant.id})`);

    // ------------------------------------------------------------ Chi nhánh
    const branchMap = new Map<string, string>();
    for (const pair of (arg("branch-map") || "").split(",").filter(Boolean)) {
      const [name, id] = pair.split("=").map((s) => s.trim());
      branchMap.set(name, id);
    }
    const existingBranches = await prisma.branch.findMany({ where: { tenantId, deletedAt: null } });
    const branchesToCreate: string[] = [];
    for (const name of meta.branches) {
      const mapped = branchMap.get(name);
      if (mapped) {
        if (!existingBranches.some((b) => b.id === mapped)) throw new Error(`Chi nhánh ${mapped} (${name}) không thuộc tenant này`);
        continue;
      }
      const found = existingBranches.find((b) => b.name.trim().toLowerCase() === name.toLowerCase());
      if (found) branchMap.set(name, found.id);
      else branchesToCreate.push(name);
    }

    // ------------------------------------------------------------ Hạn mức gói
    const maxBranches = tenant.plan?.maxBranches ?? FREE_LIMITS.maxBranches;
    const maxStaff = tenant.plan?.maxStaff ?? FREE_LIMITS.maxStaff;
    const existingUsers = await prisma.user.findMany({ where: { tenantId, deletedAt: null }, select: { loginId: true } });
    const existingLogins = new Set(existingUsers.map((u) => u.loginId));
    const newStaff = staff.filter((s) => !existingLogins.has(s.loginId));
    const quotaIssues: string[] = [];
    if (maxBranches !== -1 && existingBranches.length + branchesToCreate.length > maxBranches) {
      quotaIssues.push(`chi nhánh: ${existingBranches.length} + ${branchesToCreate.length} mới > tối đa ${maxBranches}`);
    }
    if (maxStaff !== -1 && existingUsers.length + newStaff.length > maxStaff) {
      quotaIssues.push(`nhân viên: ${existingUsers.length} + ${newStaff.length} mới > tối đa ${maxStaff}`);
    }
    console.log(`Gói: ${tenant.plan?.name ?? "Dùng thử (Free)"}`);
    console.log(`Chi nhánh: dùng có sẵn ${[...branchMap.keys()].join(", ") || "—"} · tạo mới ${branchesToCreate.join(", ") || "—"}`);
    if (quotaIssues.length) {
      const msg = `Vượt hạn mức gói — ${quotaIssues.join("; ")}`;
      if (apply && !flag("ignore-quota")) throw new Error(`${msg}. Nâng gói cho tenant hoặc thêm --ignore-quota.`);
      console.warn(`⚠ ${msg}`);
    }

    // ------------------------------------------------------------ Tính trước phần cần thêm
    const branchKey = (b: string | null) => (b ? `@${b}` : "@*");
    const existingServices = await prisma.service.findMany({ where: { tenantId, deletedAt: null }, select: { name: true, branchId: true } });
    const existingInventories = await prisma.inventory.findMany({ where: { tenantId, deletedAt: null }, select: { name: true, branchId: true } });
    const idToBranchName = new Map([...branchMap].map(([n, id]) => [id, n]));
    const itemKey = (name: string, branchId: string | null) =>
      `${name.trim().toLowerCase()}${branchKey(branchId ? idToBranchName.get(branchId) ?? branchId : null)}`;
    const serviceKeys = new Set(existingServices.map((s) => itemKey(s.name, s.branchId)));
    const inventoryKeys = new Set(existingInventories.map((s) => itemKey(s.name, s.branchId)));
    const rowKey = (name: string, branch: string | null) => `${name.trim().toLowerCase()}${branchKey(branch)}`;
    const newServices = services.filter((s) => !serviceKeys.has(rowKey(s.name, s.branch)));
    const newProducts = products.filter((p) => !inventoryKeys.has(rowKey(p.name, p.branch)));

    const existingCats = await prisma.serviceCategory.findMany({ where: { tenantId, deletedAt: null } });
    const catMap = new Map(existingCats.map((c) => [c.name.trim().toLowerCase(), c.id]));
    const newCats = categories.filter((c) => !catMap.has(c.name.toLowerCase()));

    const existingCustomers = await prisma.customer.findMany({
      where: { tenantId, deletedAt: null },
      select: { phone: true, name: true, createdAt: true },
    });
    const phones = new Set(existingCustomers.map((c) => c.phone).filter(Boolean));
    const nameDates = new Set(existingCustomers.map((c) => `${c.name}|${c.createdAt.toISOString()}`));
    const newCustomers = customers.filter((c) =>
      c.phone
        ? !phones.has(c.phone)
        : !nameDates.has(`${c.name}|${c.createdAt ? new Date(c.createdAt).toISOString() : ""}`),
    );

    const skipped = (all: number, add: number) => (all - add ? ` (bỏ qua ${all - add} đã có)` : "");
    console.log(`Nhóm dịch vụ: thêm ${newCats.length}${skipped(categories.length, newCats.length)}`);
    console.log(`Dịch vụ: thêm ${newServices.length}${skipped(services.length, newServices.length)}`);
    console.log(`Sản phẩm (kho): thêm ${newProducts.length}${skipped(products.length, newProducts.length)}`);
    console.log(
      `Nhân viên: thêm ${newStaff.length}${skipped(staff.length, newStaff.length)}` +
        (staff.length < allStaff.length ? ` · không nạp ${allStaff.length - staff.length} người đã nghỉ (thêm --include-inactive)` : ""),
    );
    console.log(
      `Khách hàng: thêm ${newCustomers.length}${skipped(customers.length, newCustomers.length)}` +
        ` · điểm cộng thêm ${newCustomers.reduce((s, c) => s + c.points, 0).toLocaleString("vi-VN")}`,
    );
    if (!apply) return;

    // ------------------------------------------------------------ Ghi
    for (const name of branchesToCreate) {
      const b = await prisma.branch.create({ data: { tenantId, name } });
      branchMap.set(name, b.id);
    }
    const bid = (name: string | null) => (name ? branchMap.get(name)! : null);

    for (const c of newCats) {
      const created = await prisma.serviceCategory.create({ data: { tenantId, name: c.name, color: c.color } });
      catMap.set(c.name.toLowerCase(), created.id);
    }
    for (const s of newServices) {
      await prisma.service.create({
        data: {
          tenantId,
          branchId: bid(s.branch),
          name: s.name,
          serviceCategory: s.category,
          categoryId: catMap.get(s.category.toLowerCase()) ?? null,
          price: s.price,
          discountAmount: s.discountAmount,
          additionalPrices: s.additionalPrices,
          duration: s.duration,
          isActive: s.isActive,
        },
      });
    }
    for (const p of newProducts) {
      await prisma.inventory.create({
        data: {
          tenantId,
          branchId: bid(p.branch),
          name: p.name,
          sellPrice: p.price,
          discountAmount: p.discountAmount,
          isActive: p.isActive,
        },
      });
    }

    const roles = await prisma.role.findMany({ where: { tenantId, deletedAt: null } });
    const roleId = async (name: string) => {
      let r = roles.find((x) => x.name.toLowerCase() === name.toLowerCase());
      if (!r) {
        r = await prisma.role.create({ data: { tenantId, name, description: ROLE_DESCRIPTIONS[name] ?? null } });
        roles.push(r);
      }
      return r.id;
    };
    // Nhân viên đang làm: mật khẩu mặc định 123456 như import-engine (cần đổi sau lần đăng nhập đầu);
    // người đã nghỉ: mật khẩu ngẫu nhiên, không ai đăng nhập được
    const defaultHash = await bcrypt.hash("123456", 10);
    for (const s of newStaff) {
      const password = s.status === "ACTIVE" ? defaultHash : await bcrypt.hash(randomBytes(24).toString("hex"), 10);
      await prisma.user.create({
        data: {
          tenantId,
          roleId: await roleId(s.role),
          loginId: s.loginId,
          name: s.name,
          email: s.email,
          phone: s.phone,
          sex: s.sex,
          baseSalary: s.baseSalary,
          status: s.status,
          password,
          note: `Nhập từ AppSheet (${meta.source})`,
          settings: { create: { theme: "light", language: "vi" } },
          userBranches: { create: s.branches.map((b) => ({ branchId: bid(b)! })) },
        },
      });
    }

    let done = 0;
    for (const c of newCustomers) {
      await prisma.customer.create({
        data: {
          tenantId,
          name: c.name,
          phone: c.phone,
          ...(c.createdAt ? { createdAt: new Date(c.createdAt) } : {}),
          // Số dư điểm cuối kỳ từ AppSheet (Điểm khả dụng), một dòng duy nhất
          ...(c.points > 0 ? { points: { create: { tenantId, point: c.points } } } : {}),
        },
      });
      if (++done % 500 === 0) console.log(`  … ${done}/${newCustomers.length} khách`);
    }

    await prisma.auditLog.create({
      data: {
        tenantId,
        actor: "Hệ thống",
        role: "Import",
        path: "prisma/import-appsheet/load.ts",
        action: `Nhập dữ liệu AppSheet (${meta.source}): ${newServices.length} dịch vụ, ${newProducts.length} sản phẩm, ${newStaff.length} nhân viên, ${newCustomers.length} khách hàng`,
        status: "SUCCESS",
      },
    });
    console.log("✅ Đã nạp xong.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(`❌ ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
