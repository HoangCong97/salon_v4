import { prisma } from "@salon/database";

/** Trạng thái salon dùng cho guard: "DELETED" khi salon đã bị xóa / không tồn tại */
export type TenantAccessStatus = string | "DELETED";

const TTL_MS = 30_000;
const cache = new Map<string, { status: TenantAccessStatus; at: number }>();

/**
 * Lấy trạng thái hiện tại của salon (cache ngắn 30 giây để không truy vấn DB mỗi request).
 * Super Admin đổi trạng thái / xóa salon thì gọi invalidateTenantStatus để có hiệu lực ngay.
 */
export async function getTenantAccessStatus(tenantId: string): Promise<TenantAccessStatus> {
  const hit = cache.get(tenantId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.status;

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { status: true, deletedAt: true },
  });
  const status = !tenant || tenant.deletedAt ? "DELETED" : tenant.status;
  cache.set(tenantId, { status, at: Date.now() });
  return status;
}

export function invalidateTenantStatus(tenantId: string) {
  cache.delete(tenantId);
}
