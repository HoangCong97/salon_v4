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
import { AuthPayload, adminActorName } from "./security/auth";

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

  @Get("super-admin/audit-logs")
  async getAuditLogs(
    @Query("search") search?: string,
    @Query("limit") limit?: string,
  ) {
    try {
      const term = search?.trim();
      const logs = await prisma.auditLog.findMany({
        where: term
          ? {
              OR: [
                { actor: { contains: term, mode: "insensitive" } },
                { action: { contains: term, mode: "insensitive" } },
                { path: { contains: term, mode: "insensitive" } },
              ],
            }
          : undefined,
        orderBy: { createdAt: "desc" },
        take: Math.min(Number(limit) || 200, 500),
      });
      return logs.map((log) => ({
        id: log.id,
        timestamp: log.createdAt.toISOString(),
        actor: log.actor,
        role: log.role,
        action: log.action,
        ip: log.ip || "—",
        status: log.status,
        path: log.path,
        payload: log.payload ? JSON.stringify(log.payload) : "{}",
      }));
    } catch (error) {
      throw new HttpException(
        `Failed to fetch audit logs: ${(error as any).message}`,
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

  @Put("tenants/:tenantId/notifications/read-all")
  async readAllTenantNotifications(@Param("tenantId") tenantId: string) {
    await prisma.notification.updateMany({
      where: { tenantId, isRead: false },
      data: { isRead: true },
    });
    return this.listNotifications(tenantId);
  }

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
      actor: adminActorName(req as Request & { auth?: AuthPayload }),
      role: "Super Admin",
      action: `Cập nhật cấu hình tích hợp "${key}"`,
      status: "WARN",
      payload: { key, changedFields },
    });

    return maskSetting(settingKey, saved.value as Record<string, unknown>);
  }
}
