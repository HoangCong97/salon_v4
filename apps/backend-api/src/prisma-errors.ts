import { HttpException, HttpStatus } from "@nestjs/common";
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

/** Bản ghi cần cập nhật / xóa không tồn tại (Prisma P2025) */
export function isNotFound(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025"
  );
}

/**
 * Lỗi vi phạm ràng buộc CHECK ở tầng Postgres (Prisma P2004 hoặc mã Postgres 23514).
 */
export function isCheckViolation(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2004") {
    return true;
  }
  const msg = error instanceof Error ? error.message : String(error ?? "");
  return msg.includes("23514") || msg.includes("violates check constraint");
}

/** Kiểm tra giá trị chuỗi nằm trong danh sách cho phép; sai thì ném 400 Bad Request */
export function assertInList<T extends string>(
  value: string,
  allowed: readonly T[],
  fieldLabel: string,
): T {
  if (!allowed.includes(value as T)) {
    throw new HttpException(
      `${fieldLabel} không hợp lệ: "${value}"`,
      HttpStatus.BAD_REQUEST,
    );
  }
  return value as T;
}

/** Chuẩn hóa SĐT nhập vào: bỏ khoảng trắng thừa, chuỗi rỗng → null */
export function cleanPhone(phone: string | null | undefined): string | null {
  const value = (phone ?? "").trim();
  return value.length > 0 ? value : null;
}
