/**
 * Phiên đăng nhập Super Admin: access token + thông tin admin, lưu trong sessionStorage
 * (đóng trình duyệt là phải đăng nhập lại).
 */
const TOKEN_KEY = "adminAccessToken";
const PROFILE_KEY = "adminProfile";

export const ADMIN_AUTH_EXPIRED_EVENT = "admin-auth:expired";

export const API_BASE = (
  import.meta.env.VITE_API_BASE_URL || "http://localhost:3000/api"
)
  .trim()
  .replace(/\/+$/, "");

export const WS_BASE = (
  import.meta.env.VITE_WS_URL ||
  API_BASE.replace(/^http/, "ws").replace(/\/api$/, "")
)
  .trim()
  .replace(/\/+$/, "");

export interface AdminProfile {
  id: string;
  username: string;
  name: string;
}

export function getAdminToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getAdminProfile(): AdminProfile | null {
  try {
    const raw = sessionStorage.getItem(PROFILE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveAdminSession(token: string, profile: AdminProfile) {
  sessionStorage.setItem(TOKEN_KEY, token);
  sessionStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
}

export function clearAdminSession() {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(PROFILE_KEY);
  } catch {
    // Bỏ qua lỗi storage
  }
}

/** fetch kèm token Super Admin; nhận 401 thì báo hết phiên để App quay về màn đăng nhập */
export async function adminFetch(input: string, init: RequestInit = {}) {
  const token = getAdminToken();
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const res = await fetch(input, { ...init, headers });
  if (res.status === 401 && token) {
    clearAdminSession();
    window.dispatchEvent(new Event(ADMIN_AUTH_EXPIRED_EVENT));
  }
  return res;
}
