import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  Query,
  Headers,
  HttpException,
  HttpStatus,
} from "@nestjs/common";
import { prisma } from "@salon/database";
import {
  INVOICE_ITEM_TYPES,
  INVOICE_PAYMENT_METHODS,
  INVOICE_PAYMENT_STATUSES,
} from "@salon/shared-types";
import { NotificationGateway } from "./notification.gateway";
import { assertInList } from "./prisma-errors";
import { deleteOldFile } from "./file-utils";
import {
  afterCursorWhere,
  decodeCursor,
  isPagedRequest,
  parseLimit,
  toPage,
  vnDateRange,
} from "./list-query";

/** Bộ lọc danh sách hóa đơn — dùng chung cho danh sách phân trang và /summary */
interface InvoiceListQuery {
  limit?: string;
  cursor?: string;
  from?: string;
  to?: string;
  staffId?: string;
  customerId?: string;
  paymentMethod?: string;
  orderSource?: string; // WALK_IN | BOOKING
  q?: string; // tìm theo tên/SĐT khách, tên thợ, tên dịch vụ/sản phẩm/gói
}

const INVOICE_LIST_INCLUDE = {
  customer: { select: { id: true, name: true, phone: true } },
  cashier: { select: { id: true, name: true, avatar: true } },
  items: {
    include: {
      stylist: { select: { id: true, name: true, avatar: true } },
    },
  },
};

// Chưa có cột order_source: hóa đơn gắn lịch hẹn = đặt online
function withOrderSource<T extends { bookingId: string | null }>(inv: T) {
  return { ...inv, orderSource: inv.bookingId ? "BOOKING" : "WALK_IN" };
}

/** Điều kiện tìm kiếm tự do. Tên mặt hàng không lưu trên invoice_items nên tra id từ danh mục trước. */
async function buildSearchWhere(tenantId: string, raw?: string) {
  const term = raw?.trim();
  if (!term) return {};
  const contains = { contains: term, mode: "insensitive" as const };
  const byName = { tenantId, deletedAt: null, name: contains };
  const [services, inventories, packages] = await Promise.all([
    prisma.service.findMany({ where: byName, select: { id: true } }),
    prisma.inventory.findMany({ where: byName, select: { id: true } }),
    prisma.servicePackage.findMany({ where: byName, select: { id: true } }),
  ]);
  const itemIds = [...services, ...inventories, ...packages].map((x) => x.id);
  return {
    OR: [
      { customer: { name: contains } },
      { customer: { phone: { contains: term } } },
      { items: { some: { deletedAt: null, stylist: { name: contains } } } },
      ...(itemIds.length
        ? [{ items: { some: { deletedAt: null, itemId: { in: itemIds } } } }]
        : []),
    ],
  };
}

async function buildInvoiceWhere(
  tenantId: string,
  branchId: string,
  q: InvoiceListQuery,
) {
  if (q.paymentMethod) {
    assertInList(q.paymentMethod, INVOICE_PAYMENT_METHODS, "Phương thức thanh toán");
  }
  if (q.orderSource) {
    assertInList(q.orderSource, ["WALK_IN", "BOOKING"], "Nguồn đơn");
  }
  const search = await buildSearchWhere(tenantId, q.q);
  return {
    ...search,
    tenantId,
    branchId,
    deletedAt: null,
    createdAt: vnDateRange(q.from, q.to),
    ...(q.customerId ? { customerId: q.customerId } : {}),
    ...(q.paymentMethod ? { paymentMethod: q.paymentMethod } : {}),
    ...(q.orderSource === "BOOKING" ? { bookingId: { not: null } } : {}),
    ...(q.orderSource === "WALK_IN" ? { bookingId: null } : {}),
    ...(q.staffId
      ? { items: { some: { staffId: q.staffId, deletedAt: null } } }
      : {}),
  };
}

@Controller("api/tenants/:tenantId/branches/:branchId/invoices")
export class InvoiceController {
  constructor(private readonly notificationGateway: NotificationGateway) {}

  // 1. GET INVOICES FOR A BRANCH
  // Có limit/cursor/from/to → trả trang { items, nextCursor } (docs/api-list-convention.md).
  // Không tham số → trả toàn bộ (cách cũ, còn dùng ở mobile) — sẽ bỏ khi mọi màn hình chuyển sang phân trang.
  @Get()
  async getInvoices(
    @Param("tenantId") tenantId: string,
    @Param("branchId") branchId: string,
    @Query() query: InvoiceListQuery,
  ) {
    try {
      if (isPagedRequest(query as Record<string, unknown>)) {
        const limit = parseLimit(query.limit);
        const cursor = decodeCursor(query.cursor);
        const rows = await prisma.invoice.findMany({
          where: {
            AND: [
              await buildInvoiceWhere(tenantId, branchId, query),
              afterCursorWhere(cursor),
            ],
          },
          include: INVOICE_LIST_INCLUDE,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: limit + 1,
        });
        const page = toPage(rows, limit);
        return { ...page, items: page.items.map(withOrderSource) };
      }

      const all = await prisma.invoice.findMany({
        where: { tenantId, branchId, deletedAt: null },
        include: INVOICE_LIST_INCLUDE,
        orderBy: { createdAt: "desc" },
      });
      return all.map(withOrderSource);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Failed to fetch invoices: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 1b. TỔNG HỢP theo cùng bộ lọc với danh sách (tính trong DB, không phụ thuộc trang đang tải)
  @Get("summary")
  async getInvoiceSummary(
    @Param("tenantId") tenantId: string,
    @Param("branchId") branchId: string,
    @Query() query: InvoiceListQuery,
  ) {
    try {
      const groups = await prisma.invoice.groupBy({
        by: ["paymentMethod"],
        where: await buildInvoiceWhere(tenantId, branchId, query),
        _sum: { finalAmount: true },
        _count: { _all: true },
      });
      let totalRevenue = 0;
      let cashRevenue = 0;
      let invoiceCount = 0;
      for (const g of groups) {
        const sum = Number(g._sum.finalAmount ?? 0);
        totalRevenue += sum;
        invoiceCount += g._count._all;
        if (g.paymentMethod === "CASH") cashRevenue += sum;
      }
      return {
        invoiceCount,
        totalRevenue,
        cashRevenue,
        // Giống cách tính cũ trên màn hình: mọi phương thức khác tiền mặt
        transferRevenue: totalRevenue - cashRevenue,
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Lỗi tổng hợp hóa đơn: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 1c. TỔNG HỢP THEO NGÀY (giờ VN) — cho tiêu đề nhóm ngày của danh sách cuộn vô hạn.
  // Bắt buộc from/to (client truyền khoảng ngày đang hiển thị) để không quét cả bảng.
  @Get("daily-summary")
  async getInvoiceDailySummary(
    @Param("tenantId") tenantId: string,
    @Param("branchId") branchId: string,
    @Query() query: InvoiceListQuery,
  ) {
    try {
      if (!query.from || !query.to) {
        throw new HttpException(
          "from và to là bắt buộc",
          HttpStatus.BAD_REQUEST,
        );
      }
      const rows = await prisma.invoice.findMany({
        where: await buildInvoiceWhere(tenantId, branchId, query),
        select: { createdAt: true, finalAmount: true },
      });
      const byDay = new Map<string, { count: number; totalNet: number }>();
      for (const r of rows) {
        const day = new Date(r.createdAt.getTime() + 7 * 3600 * 1000)
          .toISOString()
          .slice(0, 10);
        const agg = byDay.get(day) ?? { count: 0, totalNet: 0 };
        agg.count += 1;
        agg.totalNet += Number(r.finalAmount);
        byDay.set(day, agg);
      }
      return Array.from(byDay, ([date, v]) => ({ date, ...v })).sort((a, b) =>
        b.date.localeCompare(a.date),
      );
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Lỗi tổng hợp theo ngày: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 2. CREATE INVOICE (POS CHECKOUT)
  @Post()
  async createInvoice(
    @Param("tenantId") tenantId: string,
    @Param("branchId") branchId: string,
    @Headers("x-user-id") senderId: string,
    @Body()
    body: {
      customerId?: string;
      cashierId?: string;
      items: Array<{
        itemId: string;
        itemType: "SERVICE" | "PRODUCT" | "PACKAGE";
        staffId?: string;
        price: number;
        quantity: number;
        discountAmount?: number;
      }>;
      discountAmount?: number;
      paymentMethod?: string;
      paymentStatus?: string;
      note?: string;
      createdAt?: string;
    },
  ) {
    try {
      const {
        customerId,
        cashierId,
        items,
        discountAmount = 0,
        paymentMethod = "CASH",
        paymentStatus = "PAID",
        note,
        createdAt,
      } = body;

      if (!items || items.length === 0) {
        throw new HttpException(
          "Danh sách mặt hàng thanh toán không được trống",
          HttpStatus.BAD_REQUEST,
        );
      }

      assertInList(paymentMethod, INVOICE_PAYMENT_METHODS, "Phương thức thanh toán");
      assertInList(paymentStatus, INVOICE_PAYMENT_STATUSES, "Trạng thái thanh toán");

      // Calculate totals
      let totalPrice = 0;
      const invoiceItemsData: Array<{
        itemId: string;
        itemType: string;
        staffId: string | null;
        price: number;
        quantity: number;
        totalPrice: number;
        discountAmount: number;
        finalAmount: number;
        employeeCommission: number;
      }> = [];

      for (const item of items) {
        assertInList(item.itemType, INVOICE_ITEM_TYPES, "Loại mặt hàng");
        const itemTotal = item.price * item.quantity;
        const itemDiscount = item.discountAmount || 0;
        const itemFinal = itemTotal - itemDiscount;
        totalPrice += itemTotal;

        // Calculate stylized employee commission:
        // - Service: 15% of final amount
        // - Package: 10% of final amount
        // - Product: Flat 10,000 VND per quantity
        let commission = 0;
        if (item.itemType === "SERVICE") {
          commission = Math.round(itemFinal * 0.15);
        } else if (item.itemType === "PACKAGE") {
          commission = Math.round(itemFinal * 0.1);
        } else if (item.itemType === "PRODUCT") {
          commission = 10000 * item.quantity;
        }

        invoiceItemsData.push({
          itemId: item.itemId,
          itemType: item.itemType,
          staffId: item.staffId || null,
          price: item.price,
          quantity: item.quantity,
          totalPrice: itemTotal,
          discountAmount: itemDiscount,
          finalAmount: itemFinal,
          employeeCommission: commission,
        });
      }

      const finalAmount = Math.max(0, totalPrice - discountAmount);

      const isUuid = (str?: string) => {
        if (!str) return false;
        const uuidRegex =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        return uuidRegex.test(str);
      };
      const dbCustomerId = isUuid(customerId) ? customerId : null;

      // Save Invoice and items in transaction
      const savedInvoice = await prisma.$transaction(async (tx) => {
        const inv = await tx.invoice.create({
          data: {
            tenantId,
            branchId,
            customerId: dbCustomerId,
            staffId: cashierId || null,
            totalPrice,
            discountAmount,
            finalAmount,
            paymentMethod,
            paymentStatus,
            status: "COMPLETED",
            note,
            ...(createdAt ? { createdAt: new Date(createdAt) } : {}),
          },
        });

        // 1. Bulk create invoice items
        if (invoiceItemsData.length > 0) {
          await tx.invoiceItem.createMany({
            data: invoiceItemsData.map((itData) => ({
              invoiceId: inv.id,
              ...itData,
            })),
          });
        }

        // 2. Increment staff daily turn served customer count in bulk
        const staffIdsForTurns = Array.from(
          new Set(invoiceItemsData.map((it) => it.staffId).filter(Boolean)),
        ) as string[];

        if (staffIdsForTurns.length > 0) {
          const localTime = new Date(new Date().getTime() + 7 * 60 * 60 * 1000);
          const todayStr = localTime.toISOString().split("T")[0];
          const targetDate = new Date(todayStr + "T00:00:00.000Z");

          // Bulk find turns for all assigned staff today
          const turns = await tx.employeeDailyTurn.findMany({
            where: {
              tenantId,
              branchId,
              staffId: { in: staffIdsForTurns },
              workDate: targetDate,
              deletedAt: null,
            },
          });

          // Calculate total quantity per staffId in-memory
          const qtyPerStaff = new Map<string, number>();
          for (const itData of invoiceItemsData) {
            if (itData.staffId) {
              qtyPerStaff.set(
                itData.staffId,
                (qtyPerStaff.get(itData.staffId) || 0) + itData.quantity,
              );
            }
          }

          // Update turns in parallel
          const updatePromises = turns.map((turn) => {
            const qty = qtyPerStaff.get(turn.staffId) || 0;
            return tx.employeeDailyTurn.update({
              where: { id: turn.id },
              data: {
                totalCustomersToday: turn.totalCustomersToday + qty,
                updatedAt: new Date(),
              },
            });
          });

          await Promise.all(updatePromises);
        }

        return inv;
      });

      this.notificationGateway.broadcastToTenant(tenantId, "invoices.updated", {
        branchId,
        senderId,
      });
      this.notificationGateway.broadcastToTenant(
        tenantId,
        "inventories.updated",
        { branchId, senderId },
      );
      this.notificationGateway.broadcastToTenant(
        tenantId,
        "dailyTurns.updated",
        { branchId, senderId },
      );

      return await prisma.invoice.findUnique({
        where: { id: savedInvoice.id },
        include: {
          items: true,
          customer: true,
          cashier: true,
        },
      });
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Failed to perform checkout: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 3. UPDATE INVOICE (EDIT ITEMS & TIME)
  @Put(":invoiceId")
  async updateInvoice(
    @Param("tenantId") tenantId: string,
    @Param("branchId") branchId: string,
    @Param("invoiceId") invoiceId: string,
    @Headers("x-user-id") senderId: string,
    @Body()
    body: {
      createdAt?: string;
      items: Array<{
        itemId: string;
        itemType: string;
        staffId?: string;
        price: number;
        quantity: number;
        discountAmount?: number;
      }>;
    },
  ) {
    try {
      const { items, createdAt } = body;

      if (!items || items.length === 0) {
        throw new HttpException(
          "Hóa đơn phải có ít nhất 1 mặt hàng",
          HttpStatus.BAD_REQUEST,
        );
      }

      // Verify invoice exists
      const existing = await prisma.invoice.findFirst({
        where: { id: invoiceId, tenantId, branchId, deletedAt: null },
      });
      if (!existing) {
        throw new HttpException("Không tìm thấy hóa đơn", HttpStatus.NOT_FOUND);
      }

      // Calculate new totals
      let totalPrice = 0;
      let totalDiscount = 0;
      const newItemsData: Array<{
        invoiceId: string;
        itemId: string;
        itemType: string;
        staffId: string | null;
        price: number;
        quantity: number;
        totalPrice: number;
        discountAmount: number;
        finalAmount: number;
        employeeCommission: number;
      }> = [];

      for (const item of items) {
        assertInList(item.itemType, INVOICE_ITEM_TYPES, "Loại mặt hàng");
        const itemTotal = item.price * item.quantity;
        const itemDiscount = item.discountAmount || 0;
        const itemFinal = Math.max(0, itemTotal - itemDiscount);
        totalPrice += itemTotal;
        totalDiscount += itemDiscount;

        let commission = 0;
        if (item.itemType === "SERVICE") {
          commission = Math.round(itemFinal * 0.15);
        } else if (item.itemType === "PACKAGE") {
          commission = Math.round(itemFinal * 0.1);
        } else if (item.itemType === "PRODUCT") {
          commission = 10000 * item.quantity;
        }

        newItemsData.push({
          invoiceId,
          itemId: item.itemId,
          itemType: item.itemType,
          staffId: item.staffId || null,
          price: item.price,
          quantity: item.quantity,
          totalPrice: itemTotal,
          discountAmount: itemDiscount,
          finalAmount: itemFinal,
          employeeCommission: commission,
        });
      }

      const finalAmount = Math.max(0, totalPrice - totalDiscount);

      // Update in transaction
      await prisma.$transaction(async (tx) => {
        // Delete old items
        await tx.invoiceItem.deleteMany({ where: { invoiceId } });

        // Create new items
        await tx.invoiceItem.createMany({ data: newItemsData });

        // Update invoice totals and optionally createdAt
        const updateData: any = {
          totalPrice,
          discountAmount: totalDiscount,
          finalAmount,
          updatedAt: new Date(),
        };
        if (createdAt) {
          updateData.createdAt = new Date(createdAt);
        }
        await tx.invoice.update({
          where: { id: invoiceId },
          data: updateData,
        });
      });

      this.notificationGateway.broadcastToTenant(tenantId, "invoices.updated", {
        branchId,
        senderId,
      });

      return await prisma.invoice.findUnique({
        where: { id: invoiceId },
        include: { items: true, customer: true, cashier: true },
      });
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Failed to update invoice: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 3b. GẮN / GỠ ẢNH GIAO DỊCH (ảnh chuyển khoản, biên lai) — ảnh đã upload qua /tenants/:tenantId/upload (category "transactions")
  @Put(":invoiceId/transaction-image")
  async updateTransactionImage(
    @Param("tenantId") tenantId: string,
    @Param("branchId") branchId: string,
    @Param("invoiceId") invoiceId: string,
    @Headers("x-user-id") senderId: string,
    @Body() body: { imageUrl?: string | null },
  ) {
    try {
      const imageUrl = body?.imageUrl ?? null;
      if (imageUrl !== null) {
        // Chỉ nhận ảnh nằm trong thư mục giao dịch của chính salon này
        if (
          typeof imageUrl !== "string" ||
          imageUrl.length > 1000 ||
          !/^https?:\/\//i.test(imageUrl) ||
          !imageUrl.includes(`/${tenantId}/transactions/`)
        ) {
          throw new HttpException(
            "Đường dẫn ảnh giao dịch không hợp lệ",
            HttpStatus.BAD_REQUEST,
          );
        }
      }

      const existing = await prisma.invoice.findFirst({
        where: { id: invoiceId, tenantId, branchId, deletedAt: null },
        select: { id: true, imageTransaction: true },
      });
      if (!existing) {
        throw new HttpException("Không tìm thấy hóa đơn", HttpStatus.NOT_FOUND);
      }

      await prisma.invoice.update({
        where: { id: invoiceId },
        data: { imageTransaction: imageUrl },
      });

      if (existing.imageTransaction && existing.imageTransaction !== imageUrl) {
        await deleteOldFile(existing.imageTransaction);
      }

      this.notificationGateway.broadcastToTenant(tenantId, "invoices.updated", {
        branchId,
        senderId,
      });

      return { id: invoiceId, imageTransaction: imageUrl };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Failed to update transaction image: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 4. DELETE INVOICE (SOFT DELETE)
  @Delete(":invoiceId")
  async deleteInvoice(
    @Param("tenantId") tenantId: string,
    @Param("branchId") branchId: string,
    @Param("invoiceId") invoiceId: string,
    @Headers("x-user-id") senderId: string,
  ) {
    try {
      const existing = await prisma.invoice.findFirst({
        where: { id: invoiceId, tenantId, branchId, deletedAt: null },
      });
      if (!existing) {
        throw new HttpException("Không tìm thấy hóa đơn", HttpStatus.NOT_FOUND);
      }

      const now = new Date();
      await prisma.$transaction(async (tx) => {
        await tx.invoiceItem.updateMany({
          where: { invoiceId },
          data: { deletedAt: now },
        });
        await tx.invoice.update({
          where: { id: invoiceId },
          data: { deletedAt: now },
        });
      });

      this.notificationGateway.broadcastToTenant(tenantId, "invoices.updated", {
        branchId,
        senderId,
      });

      return { success: true };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Failed to delete invoice: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
