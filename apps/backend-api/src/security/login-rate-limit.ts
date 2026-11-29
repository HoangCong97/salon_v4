import { HttpException, HttpStatus } from "@nestjs/common";

/**
 * Chống dò mật khẩu: tối đa MAX_FAILURES lần sai trong WINDOW_MS cho mỗi cặp IP + tài khoản.
 * Lưu trong bộ nhớ — đủ cho một instance backend; chạy nhiều instance thì cần Redis.
 */
const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60 * 1000;

const failures = new Map<string, { count: number; firstAt: number }>();

const keyOf = (ip: string, account: string) => `${ip}|${account.toLowerCase().trim()}`;

export function assertLoginAllowed(ip: string, account: string) {
  const entry = failures.get(keyOf(ip, account));
  if (!entry) return;
  const elapsed = Date.now() - entry.firstAt;
  if (elapsed > WINDOW_MS) {
    failures.delete(keyOf(ip, account));
    return;
  }
  if (entry.count >= MAX_FAILURES) {
    const minutes = Math.ceil((WINDOW_MS - elapsed) / 60000);
    throw new HttpException(
      `Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau ${minutes} phút.`,
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

export function recordLoginFailure(ip: string, account: string) {
  const key = keyOf(ip, account);
  const entry = failures.get(key);
  if (!entry || Date.now() - entry.firstAt > WINDOW_MS) {
    failures.set(key, { count: 1, firstAt: Date.now() });
  } else {
    entry.count++;
  }
}

export function clearLoginFailures(ip: string, account: string) {
  failures.delete(keyOf(ip, account));
}

/** IP thật của request (đã bỏ tiền tố IPv6-mapped) */
export function clientIp(req: { ip?: string; socket?: { remoteAddress?: string } }) {
  return (req.ip || req.socket?.remoteAddress || "unknown").replace(/^::ffff:/, "");
}
