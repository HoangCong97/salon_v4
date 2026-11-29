import { randomBytes } from "crypto";
import { SetMetadata } from "@nestjs/common";
import { prisma } from "@salon/database";

/** Thông tin trong access token */
export interface AuthPayload {
  sub: string;
  kind: "staff" | "admin";
  name: string;
  tenantId?: string;
  status?: string;
  /** Có khi Super Admin đăng nhập thay chủ salon: tên Super Admin */
  impersonatedBy?: string;
}

/**
 * Tên Super Admin đang thao tác để ghi nhật ký. Đọc từ DB (không lấy tên trong token)
 * để tên mới có hiệu lực ngay sau khi admin đổi tên hiển thị.
 */
export async function adminActorName(req: { auth?: AuthPayload }): Promise<string> {
  if (req.auth?.kind !== "admin") return "Super Admin";
  const admin = await prisma.sysAdmin.findUnique({
    where: { id: req.auth.sub },
    select: { name: true },
  });
  return admin?.name || req.auth.name || "Super Admin";
}

/** Gắn lên controller/handler không yêu cầu đăng nhập */
export const IS_PUBLIC = "isPublic";
export const Public = () => SetMetadata(IS_PUBLIC, true);

/**
 * Cho phép thao tác ghi khi salon đang ở chế độ chỉ xem (bị tạm ngưng hoặc hết hạn gói).
 * Chỉ dùng cho việc salon cần làm để được mở lại (gửi yêu cầu mua / gia hạn gói) hoặc thao tác
 * không đổi dữ liệu nghiệp vụ (đánh dấu đã đọc thông báo).
 */
export const ALLOW_WHEN_TENANT_SUSPENDED = "allowWhenTenantSuspended";
export const AllowWhenTenantSuspended = () =>
  SetMetadata(ALLOW_WHEN_TENANT_SUSPENDED, true);

let devSecret: string | null = null;

/**
 * JWT_SECRET bắt buộc ở production. Ở dev nếu thiếu sẽ sinh ngẫu nhiên
 * (mọi phiên đăng nhập mất hiệu lực khi khởi động lại backend).
 */
export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret && secret.length >= 32) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET (tối thiểu 32 ký tự) là bắt buộc ở production");
  }
  if (!devSecret) {
    devSecret = randomBytes(48).toString("hex");
    console.warn(
      "⚠️  JWT_SECRET chưa được cấu hình — dùng khóa ngẫu nhiên tạm thời (đăng nhập lại sau mỗi lần khởi động).",
    );
  }
  return devSecret;
}

export const TOKEN_TTL = {
  staff: "12h",
  staffRemember: "30d",
  admin: "8h",
} as const;

/** Lấy token từ header "Authorization: Bearer <token>" */
export function extractBearerToken(header?: string | string[]) {
  const value = Array.isArray(header) ? header[0] : header;
  if (!value?.startsWith("Bearer ")) return null;
  return value.slice("Bearer ".length).trim() || null;
}
