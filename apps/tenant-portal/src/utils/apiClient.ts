/**
 * API Client Wrapper
 * ---
 * Chuẩn hóa tất cả API calls trong tenant-portal.
 * - Base URL từ env variable VITE_API_URL
 * - Tự động handle JSON parse/stringify
 * - Throw structured error message
 * - Hỗ trợ GET, POST, PUT, DELETE
 */

import { authFetch } from "./authToken";

export const getApiBase = () => {
  const configured = (import.meta.env.VITE_API_BASE_URL || "")
    .trim()
    .replace(/\/+$/, "");
  if (configured) return configured;

  const host =
    typeof window !== "undefined" && window.location.hostname
      ? window.location.hostname
      : "localhost";
  return `http://${host}:3000/api`;
};

export const getWsBase = () => {
  const configuredWs = (import.meta.env.VITE_WS_URL || "")
    .trim()
    .replace(/\/+$/, "");
  if (configuredWs) return configuredWs;

  const configuredApi = (import.meta.env.VITE_API_BASE_URL || "")
    .trim()
    .replace(/\/+$/, "");
  if (configuredApi) {
    return configuredApi.replace(/^http/, "ws").replace(/\/api$/, "");
  }

  const isHttps =
    typeof window !== "undefined" && window.location.protocol === "https:";
  const protocol = isHttps ? "wss:" : "ws:";
  const host =
    typeof window !== "undefined" && window.location.hostname
      ? window.location.hostname
      : "localhost";
  const port = import.meta.env.DEV
    ? "3000"
    : typeof window !== "undefined"
      ? window.location.port
      : "";
  const hostWithPort = port ? `${host}:${port}` : host;

  return `${protocol}//${hostWithPort}`;
};

interface ApiError extends Error {
  status: number;
  data?: any;
}

/**
 * Gọi API endpoint và trả về dữ liệu đã parse JSON.
 * @param endpoint - API path (ví dụ: `/tenants/123/staff`)
 * @param options - Fetch options (method, body, headers, etc.)
 * @throws {ApiError} Nếu response status không OK
 */
export async function apiClient<T = any>(
  endpoint: string,
  options?: RequestInit,
): Promise<T> {
  let userStatus = "";
  let userId = "";
  try {
    const storedUser =
      localStorage.getItem("user") || sessionStorage.getItem("user");
    if (storedUser) {
      const parsed = JSON.parse(storedUser);
      if (parsed && parsed.status) {
        userStatus = parsed.status;
      }
      if (parsed && parsed.id) {
        userId = parsed.id;
      }
    }
  } catch (e) {
    // Ignore storage parse error
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(userStatus ? { "X-User-Status": userStatus } : {}),
    ...(userId ? { "X-User-Id": userId } : {}),
    ...(options?.headers as Record<string, string>),
  };

  const res = await authFetch(`${getApiBase()}${endpoint}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    const error = new Error(
      errData.message || `API Error: ${res.status} ${res.statusText}`,
    ) as ApiError;
    error.status = res.status;
    error.data = errData;
    throw error;
  }

  // Một số endpoint DELETE trả về 204 No Content
  const text = await res.text();
  if (!text) return undefined as T;

  return JSON.parse(text) as T;
}

/**
 * Shorthand helpers cho các HTTP methods phổ biến
 */
export const api = {
  get: <T = any>(endpoint: string) => apiClient<T>(endpoint),

  post: <T = any>(endpoint: string, body?: any) =>
    apiClient<T>(endpoint, {
      method: "POST",
      body: body ? JSON.stringify(body) : undefined,
    }),

  put: <T = any>(endpoint: string, body?: any) =>
    apiClient<T>(endpoint, {
      method: "PUT",
      body: body ? JSON.stringify(body) : undefined,
    }),

  patch: <T = any>(endpoint: string, body?: any) =>
    apiClient<T>(endpoint, {
      method: "PATCH",
      body: body ? JSON.stringify(body) : undefined,
    }),

  delete: <T = any>(endpoint: string) =>
    apiClient<T>(endpoint, { method: "DELETE" }),
};
