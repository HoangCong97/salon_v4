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
import { AuthPayload, IS_PUBLIC, extractBearerToken } from "./auth";

const MUTATION_METHODS = ["POST", "PUT", "PATCH", "DELETE"];

/**
 * Guard toàn cục: mọi API yêu cầu access token trừ route gắn @Public().
 * - /api/super-admin/* chỉ dành cho token Super Admin.
 * - Token nhân viên chỉ truy cập được :tenantId của chính salon mình.
 * - Header x-user-id / x-user-status được ghi đè từ token, không tin giá trị client gửi.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
  ) {}

  canActivate(context: ExecutionContext): boolean {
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

    if (payload.status === "SUSPENDED" && MUTATION_METHODS.includes(req.method)) {
      throw new ForbiddenException(
        "Tài khoản đang bị tạm ngưng, không được phép thực hiện thao tác này.",
      );
    }

    req.headers["x-user-id"] = payload.sub;
    req.headers["x-user-status"] = payload.status ?? "";
    return true;
  }
}
