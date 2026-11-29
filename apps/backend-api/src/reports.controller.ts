import {
  Controller,
  Get,
  Param,
  Query,
  Req,
  HttpException,
  HttpStatus,
} from "@nestjs/common";
import { Request } from "express";
import { prisma } from "@salon/database";
import { AuthPayload } from "./security/auth";

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/** Khoảng thời gian [đầu tháng, đầu tháng sau) theo giờ Việt Nam cho chuỗi yyyy-MM */
function monthRange(month?: string) {
  const nowVN = new Date(Date.now() + VN_OFFSET_MS);
  const [y, m] =
    month && /^\d{4}-\d{2}$/.test(month)
      ? month.split("-").map(Number)
      : [nowVN.getUTCFullYear(), nowVN.getUTCMonth() + 1];
  const start = new Date(Date.UTC(y, m - 1, 1) - VN_OFFSET_MS);
  const end = new Date(Date.UTC(y, m, 1) - VN_OFFSET_MS);
  return { start, end, label: `${String(m).padStart(2, "0")}/${y}` };
}

function todayRange() {
  const todayStr = new Date(Date.now() + VN_OFFSET_MS).toISOString().split("T")[0];
  return {
    start: new Date(`${todayStr}T00:00:00+07:00`),
    end: new Date(`${todayStr}T23:59:59.999+07:00`),
  };
}

@Controller("api/tenants/:tenantId")
export class ReportsController {
  // Báo cáo tháng của chi nhánh: doanh thu theo hình thức thanh toán + dịch vụ bán chạy
  @Get("branches/:branchId/reports/summary")
  async getSummary(
    @Param("tenantId") tenantId: string,
    @Param("branchId") branchId: string,
    @Query("month") month?: string,
  ) {
    try {
      const { start, end, label } = monthRange(month);
      const invoiceWhere = {
        tenantId,
        branchId,
        deletedAt: null,
        status: { not: "CANCELLED" },
        createdAt: { gte: start, lt: end },
      };

      const [byMethod, serviceItems] = await Promise.all([
        prisma.invoice.groupBy({
          by: ["paymentMethod"],
          where: invoiceWhere,
          _sum: { finalAmount: true },
          _count: true,
        }),
        prisma.invoiceItem.groupBy({
          by: ["itemId"],
          where: { deletedAt: null, itemType: "SERVICE", invoice: invoiceWhere },
          _sum: { finalAmount: true, quantity: true },
        }),
      ]);

      // Gộp các mã cũ (TRANSFER) với BANK_TRANSFER
      const methodTotals = new Map<string, { amount: number; count: number }>();
      for (const row of byMethod) {
        const method = row.paymentMethod === "TRANSFER" ? "BANK_TRANSFER" : row.paymentMethod;
        const current = methodTotals.get(method) ?? { amount: 0, count: 0 };
        current.amount += Number(row._sum.finalAmount ?? 0);
        current.count += row._count;
        methodTotals.set(method, current);
      }
      const totalRevenue = [...methodTotals.values()].reduce((s, m) => s + m.amount, 0);
      const paymentMethods = [...methodTotals.entries()]
        .map(([method, { amount, count }]) => ({
          method,
          amount,
          invoiceCount: count,
          percentage: totalRevenue > 0 ? Math.round((amount / totalRevenue) * 100) : 0,
        }))
        .sort((a, b) => b.amount - a.amount);

      const top = serviceItems
        .sort((a, b) => Number(b._sum.finalAmount ?? 0) - Number(a._sum.finalAmount ?? 0))
        .slice(0, 10);
      const services = await prisma.service.findMany({
        where: { id: { in: top.map((t) => t.itemId) } },
        select: { id: true, name: true },
      });
      const nameById = new Map(services.map((s) => [s.id, s.name]));
      const topServices = top.map((t) => ({
        serviceId: t.itemId,
        name: nameById.get(t.itemId) ?? "Dịch vụ đã xóa",
        count: t._sum.quantity ?? 0,
        revenue: Number(t._sum.finalAmount ?? 0),
      }));

      return { period: label, totalRevenue, paymentMethods, topServices };
    } catch (error) {
      throw new HttpException(
        `Failed to build report: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // Hoa hồng tạm tính hôm nay của chính nhân viên đang đăng nhập
  @Get("my-earnings/today")
  async getMyEarningsToday(
    @Param("tenantId") tenantId: string,
    @Req() req: Request & { auth?: AuthPayload },
  ) {
    const staffId = req.auth?.sub;
    if (!staffId || req.auth?.kind !== "staff") {
      throw new HttpException("Chỉ dành cho nhân viên", HttpStatus.FORBIDDEN);
    }
    const { start, end } = todayRange();
    const items = await prisma.invoiceItem.findMany({
      where: {
        staffId,
        deletedAt: null,
        invoice: {
          tenantId,
          deletedAt: null,
          status: { not: "CANCELLED" },
          createdAt: { gte: start, lte: end },
        },
      },
      select: { itemType: true, quantity: true, employeeCommission: true },
    });

    let serviceCommission = 0;
    let productCommission = 0;
    let servicesCompleted = 0;
    for (const item of items) {
      const commission = Number(item.employeeCommission);
      if (item.itemType === "SERVICE") {
        serviceCommission += commission;
        servicesCompleted += item.quantity;
      } else {
        productCommission += commission;
      }
    }
    return {
      totalCommission: serviceCommission + productCommission,
      serviceCommission,
      productCommission,
      servicesCompleted,
    };
  }
}
