import { randomBytes } from "crypto";

/**
 * Mã dùng một lần để Super Admin đăng nhập thay chủ salon.
 * internal-admin xin mã (60 giây) → mở tenant-portal với ?impersonate=<mã> → tenant-portal đổi mã lấy token.
 * Token không đi qua URL nên không lọt vào lịch sử trình duyệt / log máy chủ.
 * Lưu trong bộ nhớ: backend chạy một tiến trình; khởi động lại thì mã cũ mất hiệu lực (chấp nhận được với TTL 60 giây).
 */
export const IMPERSONATION_CODE_TTL_MS = 60_000;
export const IMPERSONATION_TOKEN_TTL = "30m";

interface Grant {
  userId: string;
  tenantId: string;
  adminName: string;
  expiresAt: number;
}

const grants = new Map<string, Grant>();

export function issueImpersonationCode(grant: Omit<Grant, "expiresAt">): string {
  // Dọn mã hết hạn
  const now = Date.now();
  for (const [code, g] of grants) if (g.expiresAt <= now) grants.delete(code);

  const code = randomBytes(24).toString("base64url");
  grants.set(code, { ...grant, expiresAt: now + IMPERSONATION_CODE_TTL_MS });
  return code;
}

/** Lấy và hủy mã (chỉ dùng được một lần); null nếu sai hoặc hết hạn */
export function consumeImpersonationCode(code: string): Grant | null {
  const grant = grants.get(code);
  if (!grant) return null;
  grants.delete(code);
  return grant.expiresAt > Date.now() ? grant : null;
}
