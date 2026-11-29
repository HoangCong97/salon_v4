import * as bcrypt from "bcryptjs";

const SALT_ROUNDS = 10;

/** Chuỗi đã là hash bcrypt hay chưa (dữ liệu cũ lưu mật khẩu dạng chữ thường) */
export const isPasswordHash = (value?: string | null) =>
  !!value && /^\$2[aby]\$\d{2}\$/.test(value);

export const hashPassword = (plain: string) => bcrypt.hash(plain, SALT_ROUNDS);

/**
 * So khớp mật khẩu. Vẫn chấp nhận mật khẩu cũ dạng chữ thường để không khóa tài khoản
 * chưa được băm; nơi gọi nên băm lại ngay khi khớp (xem AuthController).
 */
export async function verifyPassword(plain: string, stored?: string | null) {
  if (!stored) return false;
  if (isPasswordHash(stored)) return bcrypt.compare(plain, stored);
  return plain === stored;
}

/** Bỏ trường password trước khi trả dữ liệu về client */
export function withoutPassword<T extends { password?: unknown }>(record: T) {
  const { password: _password, ...rest } = record;
  return rest;
}
