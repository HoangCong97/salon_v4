import { z } from "zod";

/**
 * Format number to VND Currency format (e.g. 150,000 đ)
 */
export function formatCurrencyVND(amount: number | string): string {
  const value = typeof amount === "string" ? parseFloat(amount) : amount;
  if (isNaN(value)) return "0 đ";
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
  }).format(value);
}

/**
 * Format Date to Vietnamese format (e.g. 23/06/2026 17:30)
 */
export function formatDateVN(
  date: Date | string | number,
  includeTime = true,
): string {
  const d = new Date(date);
  if (isNaN(d.getTime())) return "";

  const options: Intl.DateTimeFormatOptions = {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  };

  if (includeTime) {
    options.hour = "2-digit";
    options.minute = "2-digit";
    options.hour12 = false;
  }

  return new Intl.DateTimeFormat("vi-VN", options).format(d);
}

/**
 * Format thời gian tương đối (e.g. "5 phút trước"); quá 7 ngày thì hiện ngày tháng
 */
export function formatTimeAgo(date: Date | string | number): string {
  const d = new Date(date);
  if (isNaN(d.getTime())) return "";

  const minutes = Math.floor((Date.now() - d.getTime()) / 60_000);
  if (minutes < 1) return "Vừa xong";
  if (minutes < 60) return `${minutes} phút trước`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ trước`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} ngày trước`;
  return formatDateVN(d, false);
}

/**
 * Login validation schema
 */
export const LoginSchema = z.object({
  email: z.string().email("Email không hợp lệ"),
  password: z.string().min(6, "Mật khẩu phải từ 6 ký tự"),
});

export * from "./constants/financialColors";
