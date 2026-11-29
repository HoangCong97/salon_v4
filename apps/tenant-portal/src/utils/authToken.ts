/**
 * Access token của phiên đăng nhập.
 * Lưu cả localStorage & sessionStorage giống các khóa phiên khác trong useAuthStore.
 */
const TOKEN_KEY = "accessToken";

/** Phát ra khi API trả 401 — useAuthStore lắng nghe để đăng xuất */
export const AUTH_EXPIRED_EVENT = "auth:expired";

export function getAccessToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAccessToken(token: string) {
  try {
    localStorage.setItem(TOKEN_KEY, token);
    sessionStorage.setItem(TOKEN_KEY, token);
  } catch {
    // Bỏ qua lỗi storage
  }
}

export function clearAccessToken() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // Bỏ qua lỗi storage
  }
}

/** fetch kèm header Authorization; tự báo hết phiên khi nhận 401 */
export async function authFetch(input: string, init: RequestInit = {}) {
  const token = getAccessToken();
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const res = await fetch(input, { ...init, headers });
  if (res.status === 401 && token) {
    window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
  }
  return res;
}
