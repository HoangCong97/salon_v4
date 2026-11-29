import {
  Controller,
  Get,
  Put,
  Body,
  Param,
  Query,
  Req,
  HttpStatus,
  HttpException,
} from "@nestjs/common";
import { Request } from "express";
import { prisma, Prisma } from "@salon/database";
import { writeAuditLog } from "./system-log";
import { assertInList } from "./prisma-errors";

const AUDIT_STATUSES = ["SUCCESS", "FAILED", "WARN"] as const;
import { AllowWhenTenantSuspended, AuthPayload, adminActorName } from "./security/auth";

const SETTING_KEYS = ["sms", "email", "payment", "bank"] as const;
type SettingKey = (typeof SETTING_KEYS)[number];

// Các trường bí mật: chỉ trả về dạng che, giữ nguyên giá trị cũ nếu client gửi lại bản che
const SECRET_FIELDS: Record<SettingKey, string[]> = {
  sms: ["token"],
  email: ["apiKey"],
  payment: ["hashSecret"],
  bank: [],
};

const MASK = "••••••••";

const maskSecret = (value: unknown) =>
  typeof value === "string" && value ? `${MASK}${value.slice(-4)}` : "";

function maskSetting(key: SettingKey, value: Record<string, unknown>) {
  const masked = { ...value };
  for (const field of SECRET_FIELDS[key]) masked[field] = maskSecret(value[field]);
  return masked;
}

/**
 * Nhật ký hệ thống, thông báo và cấu hình tích hợp.
 */
@Controller("api")
export class SystemController {
  /* ------------------------------ Audit logs ------------------------------ */

  /**
   * Nhật ký hệ thống: lọc phía server và phân trang theo con trỏ (createdAt|id).
   * from / to: yyyy-MM-dd theo giờ Việt Nam. Trả { items, nextCursor }.
   */
  @Get("super-admin/audit-logs")
  async getAuditLogs(
    @Query("search") search?: string,
    @Query("status") status?: string,
    @Query("tenantId") tenantId?: string,
    @Query("from") from?: string,
    @Query("to") to?: string,
    @Query("cursor") cursor?: string,
    @Query("limit") limit?: string,
  ) {
    try {
      const take = Math.min(Math.max(Number(limit) || 50, 1), 200);
      const and: Prisma.AuditLogWhereInput[] = [];

      const term = search?.trim();
      if (term) {
        and.push({
          OR: [
            { actor: { contains: term, mode: "insensitive" } },
            { action: { contains: term, mode: "insensitive" } },
            { path: { contains: term, mode: "insensitive" } },
          ],
        });
      }
      if (status) {
        and.push({ status: assertInList(status, AUDIT_STATUSES, "Trạng thái nhật ký") });
      }
      if (tenantId === "system") and.push({ tenantId: null });
      else if (tenantId) and.push({ tenantId });

      const isDate = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
      if (from) {
        if (!isDate(from)) throw new HttpException("Ngày bắt đầu không hợp lệ", HttpStatus.BAD_REQUEST);
        and.push({ createdAt: { gte: new Date(`${from}T00:00:00+07:00`) } });
      }
      if (to) {
        if (!isDate(to)) throw new HttpException("Ngày kết thúc không hợp lệ", HttpStatus.BAD_REQUEST);
        and.push({ createdAt: { lte: new Date(`${to}T23:59:59.999+07:00`) } });
      }
      if (cursor) {
        const [iso, id] = cursor.split("|");
        const at = new Date(iso);
        if (!id || Number.isNaN(at.getTime())) {
          throw new HttpException("Con trỏ phân trang không hợp lệ", HttpStatus.BAD_REQUEST);
        }
        and.push({ OR: [{ createdAt: { lt: at } }, { createdAt: at, id: { lt: id } }] });
      }

      const rows = await prisma.auditLog.findMany({
        where: and.length ? { AND: and } : undefined,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: take + 1,
      });
      const page = rows.slice(0, take);

      // Tên salon cho cột "Salon" (nhật ký không có quan hệ khóa ngoại tới tenants)
      const ids = [...new Set(page.map((l) => l.tenantId).filter((v): v is string => !!v))];
      const tenants = ids.length
        ? await prisma.tenant.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })
        : [];
      const tenantName = new Map(tenants.map((t) => [t.id, t.name]));

      const last = page[page.length - 1];
      return {
        items: page.map((log) => ({
          id: log.id,
          timestamp: log.createdAt.toISOString(),
          actor: log.actor,
          role: log.role,
          action: log.action,
          ip: log.ip || "—",
          status: log.status,
          path: log.path,
          tenantId: log.tenantId,
          tenantName: log.tenantId ? (tenantName.get(log.tenantId) ?? "Salon đã xóa") : null,
          payload: log.payload ? JSON.stringify(log.payload) : "{}",
        })),
        nextCursor:
          rows.length > take && last ? `${last.createdAt.toISOString()}|${last.id}` : null,
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Không tải được nhật ký: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /* ----------------------------- Notifications ---------------------------- */

  private async listNotifications(tenantId: string | null) {
    const [items, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: { tenantId },
        orderBy: { createdAt: "desc" },
        take: 30,
      }),
      prisma.notification.count({ where: { tenantId, isRead: false } }),
    ]);
    return {
      unreadCount,
      items: items.map((n) => ({
        id: n.id,
        type: n.type,
        message: n.message,
        isRead: n.isRead,
        createdAt: n.createdAt.toISOString(),
      })),
    };
  }

  @Get("super-admin/notifications")
  async getAdminNotifications() {
    return this.listNotifications(null);
  }

  @Put("super-admin/notifications/read-all")
  async readAllAdminNotifications() {
    await prisma.notification.updateMany({
      where: { tenantId: null, isRead: false },
      data: { isRead: true },
    });
    return this.listNotifications(null);
  }

  @Put("super-admin/notifications/:id/read")
  async readAdminNotification(@Param("id") id: string) {
    await prisma.notification.updateMany({
      where: { id, tenantId: null },
      data: { isRead: true },
    });
    return this.listNotifications(null);
  }

  @Get("tenants/:tenantId/notifications")
  async getTenantNotifications(@Param("tenantId") tenantId: string) {
    return this.listNotifications(tenantId);
  }

  @AllowWhenTenantSuspended()
  @Put("tenants/:tenantId/notifications/read-all")
  async readAllTenantNotifications(@Param("tenantId") tenantId: string) {
    await prisma.notification.updateMany({
      where: { tenantId, isRead: false },
      data: { isRead: true },
    });
    return this.listNotifications(tenantId);
  }

  @AllowWhenTenantSuspended()
  @Put("tenants/:tenantId/notifications/:id/read")
  async readTenantNotification(
    @Param("tenantId") tenantId: string,
    @Param("id") id: string,
  ) {
    await prisma.notification.updateMany({
      where: { id, tenantId },
      data: { isRead: true },
    });
    return this.listNotifications(tenantId);
  }

  /* ------------------------------- Settings ------------------------------- */

  // Tài khoản nhận tiền mua gói SaaS — salon cần đọc để chuyển khoản, nên không yêu cầu quyền admin
  @Get("saas/bank-info")
  async getSaasBankInfo() {
    const row = await prisma.systemSetting.findUnique({ where: { key: "bank" } });
    return row?.value ?? null;
  }

  @Get("super-admin/settings")
  async getSettings() {
    const rows = await prisma.systemSetting.findMany({
      where: { key: { in: [...SETTING_KEYS] } },
    });
    const result: Record<string, unknown> = {};
    for (const row of rows) {
      result[row.key] = maskSetting(
        row.key as SettingKey,
        row.value as Record<string, unknown>,
      );
    }
    return result;
  }

  @Put("super-admin/settings/:key")
  async updateSetting(
    @Param("key") key: string,
    @Body() body: Record<string, unknown>,
    @Req() req: Request,
  ) {
    if (!SETTING_KEYS.includes(key as SettingKey)) {
      throw new HttpException("Unknown setting key", HttpStatus.BAD_REQUEST);
    }
    const settingKey = key as SettingKey;

    const existing = await prisma.systemSetting.findUnique({ where: { key } });
    const previous = (existing?.value ?? {}) as Record<string, unknown>;
    const next: Record<string, unknown> = { ...previous, ...body };
    for (const field of SECRET_FIELDS[settingKey]) {
      const incoming = body[field];
      if (typeof incoming === "string" && incoming.startsWith(MASK)) {
        next[field] = previous[field];
      }
    }

    const saved = await prisma.systemSetting.upsert({
      where: { key },
      create: { key, value: next as Prisma.InputJsonValue },
      update: { value: next as Prisma.InputJsonValue },
    });

    const changedFields = Object.keys(body).filter(
      (f) => JSON.stringify(previous[f]) !== JSON.stringify(next[f]),
    );
    await writeAuditLog({
      req,
      actor: await adminActorName(req as Request & { auth?: AuthPayload }),
      role: "Super Admin",
      action: `Cập nhật cấu hình tích hợp "${key}"`,
      status: "WARN",
      payload: { key, changedFields },
    });

    return maskSetting(settingKey, saved.value as Record<string, unknown>);
  }
}
