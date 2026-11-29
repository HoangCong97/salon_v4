import { Request } from "express";
import { prisma, Prisma } from "@salon/database";
import { NotificationGateway } from "./notification.gateway";

export type AuditStatus = "SUCCESS" | "FAILED" | "WARN";

/**
 * Ghi nhật ký thao tác vào bảng sys_audit_logs.
 * Không bao giờ throw — lỗi ghi log không được làm hỏng nghiệp vụ chính.
 */
export async function writeAuditLog(entry: {
  req?: Request;
  actor: string;
  role: string;
  action: string;
  status?: AuditStatus;
  tenantId?: string | null;
  payload?: Record<string, unknown>;
}) {
  try {
    const req = entry.req;
    const forwarded = req?.headers["x-forwarded-for"];
    const ip =
      (Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(",")[0]) ||
      req?.socket?.remoteAddress ||
      null;

    await prisma.auditLog.create({
      data: {
        actor: entry.actor,
        role: entry.role,
        action: entry.action,
        path: req ? `${req.method} ${req.originalUrl}` : "INTERNAL",
        ip: ip?.replace(/^::ffff:/, "") ?? null,
        status: entry.status ?? "SUCCESS",
        tenantId: entry.tenantId ?? null,
        payload: (entry.payload ?? undefined) as Prisma.InputJsonValue | undefined,
      },
    });
  } catch (error) {
    console.error("Failed to write audit log:", error);
  }
}

/**
 * Tạo thông báo. tenantId = null → thông báo cho Super Admin (internal-admin).
 * Báo cho client qua WebSocket để chuông thông báo tự cập nhật.
 */
export async function createNotification(
  gateway: NotificationGateway,
  entry: { tenantId?: string | null; type: string; message: string },
) {
  try {
    const notification = await prisma.notification.create({
      data: {
        tenantId: entry.tenantId ?? null,
        type: entry.type,
        message: entry.message,
      },
    });
    if (entry.tenantId) {
      gateway.broadcastToTenant(entry.tenantId, "notifications.updated", {
        id: notification.id,
      });
    } else {
      gateway.broadcast("admin-notifications.updated", { id: notification.id });
    }
  } catch (error) {
    console.error("Failed to create notification:", error);
  }
}
