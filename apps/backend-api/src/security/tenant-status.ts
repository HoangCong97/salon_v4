import { prisma } from "@salon/database";
import { isPlanExpired } from "../saas-plan";

/** Trạng thái salon dùng cho guard: "DELETED" khi salon đã bị xóa / không tồn tại */
export interface TenantAccess {
  status: string | "DELETED";
  /** Gói đã hết hạn → salon chỉ được xem */
  planExpired: boolean;
}

const TTL_MS = 30_000;
const cache = new Map<string, { status: string; planExpiresAt: Date | null; at: number }>();

/**
 * Trạng thái hiện tại của salon (cache ngắn 30 giây để không truy vấn DB mỗi request).
 * Hết hạn gói được tính lại mỗi lần theo planExpiresAt nên không cần job chạy định kỳ.
 * Super Admin đổi trạng thái / đổi gói / duyệt hóa đơn / xóa salon thì gọi invalidateTenantStatus.
 */
export async function getTenantAccess(tenantId: string): Promise<TenantAccess> {
  let hit = cache.get(tenantId);
  if (!hit || Date.now() - hit.at >= TTL_MS) {
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { status: true, deletedAt: true, planExpiresAt: true },
    });
    hit = {
      status: !tenant || tenant.deletedAt ? "DELETED" : tenant.status,
      planExpiresAt: tenant?.planExpiresAt ?? null,
      at: Date.now(),
    };
    cache.set(tenantId, hit);
  }
  return { status: hit.status, planExpired: isPlanExpired(hit.planExpiresAt) };
}

export function invalidateTenantStatus(tenantId: string) {
  cache.delete(tenantId);
}
