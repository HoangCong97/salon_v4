import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { Request } from "express";
import {
  ALLOW_WHEN_TENANT_SUSPENDED,
  AuthPayload,
  IS_PUBLIC,
  extractBearerToken,
} from "./auth";
import { getTenantAccessStatus } from "./tenant-status";

const MUTATION_METHODS = ["POST", "PUT", "PATCH", "DELETE"];

/**
 * Guard toàn cục: mọi API yêu cầu access token trừ route gắn @Public().
 * - /api/super-admin/* chỉ dành cho token Super Admin.
 * - Token nhân viên chỉ truy cập được :tenantId của chính salon mình.
 * - Salon đã xóa: chặn mọi request. Salon bị tạm ngưng (hoặc nhân viên bị tạm ngưng):
 *   chỉ được xem, chặn mọi thao tác ghi. Trạng thái salon đọc từ DB (cache ngắn) nên
 *   có hiệu lực ngay cả với token cấp trước khi salon bị tạm ngưng.
 * - Header x-user-id / x-user-status được ghi đè từ token, không tin giá trị client gửi.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== "http") return true;

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<Request & { auth?: AuthPayload }>();
    const token = extractBearerToken(req.headers.authorization);
    if (!token) throw new UnauthorizedException("Vui lòng đăng nhập");

    let payload: AuthPayload;
    try {
      payload = this.jwt.verify<AuthPayload>(token);
    } catch {
      throw new UnauthorizedException("Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại");
    }
    req.auth = payload;

    if (payload.kind === "admin") return true;

    if (req.path.startsWith("/api/super-admin")) {
      throw new ForbiddenException("Chỉ Super Admin được phép truy cập");
    }

    const tenantId = req.params?.tenantId;
    if (tenantId && tenantId !== payload.tenantId) {
      throw new ForbiddenException("Không có quyền truy cập dữ liệu của salon khác");
    }

    const tenantStatus = payload.tenantId
      ? await getTenantAccessStatus(payload.tenantId)
      : "DELETED";
    if (tenantStatus === "DELETED") {
      throw new UnauthorizedException("Salon không còn tồn tại trên hệ thống");
    }

    if (MUTATION_METHODS.includes(req.method)) {
      const allowWhenSuspended = this.reflector.getAllAndOverride<boolean>(
        ALLOW_WHEN_TENANT_SUSPENDED,
        [context.getHandler(), context.getClass()],
      );
      if (tenantStatus === "SUSPENDED" && !allowWhenSuspended) {
        throw new ForbiddenException(
          "Salon đang bị tạm ngưng, chỉ được xem dữ liệu. Vui lòng liên hệ bộ phận hỗ trợ.",
        );
      }
      if (payload.status === "SUSPENDED") {
        throw new ForbiddenException(
          "Tài khoản đang bị tạm ngưng, không được phép thực hiện thao tác này.",
        );
      }
    }

    req.headers["x-user-id"] = payload.sub;
    req.headers["x-user-status"] = payload.status ?? "";
    return true;
  }
}
