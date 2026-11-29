import { Prisma } from "@salon/database";

/**
 * Lỗi vi phạm ràng buộc duy nhất (Prisma P2002). Truyền `column` để chỉ bắt đúng
 * ràng buộc chứa cột đó, ví dụ "phone" (customers_tenant_phone_active_key)
 * hoặc "login_id" (users_tenant_login_active_key).
 */
export function isUniqueViolation(error: unknown, column?: string): boolean {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== "P2002"
  ) {
    return false;
  }
  if (!column) return true;
  const target = (error.meta as { target?: unknown } | undefined)?.target;
  return Array.isArray(target)
    ? target.includes(column)
    : typeof target === "string" && target.includes(column);
}

/** Chuẩn hóa SĐT nhập vào: bỏ khoảng trắng thừa, chuỗi rỗng → null */
export function cleanPhone(phone: string | null | undefined): string | null {
  const value = (phone ?? "").trim();
  return value.length > 0 ? value : null;
}
