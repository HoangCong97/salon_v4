import {
  Controller,
  Post,
  Body,
  Req,
  HttpStatus,
  HttpException,
} from "@nestjs/common";
import { prisma } from "@salon/database";
import { Request } from "express";
import { JwtService } from "@nestjs/jwt";
import { ensureStandardRolesAndPermissions } from "./staff.controller";
import { writeAuditLog } from "./system-log";
import { AuthPayload, Public, TOKEN_TTL } from "./security/auth";
import { hashPassword, isPasswordHash, verifyPassword } from "./security/password";
import {
  assertLoginAllowed,
  clearLoginFailures,
  clientIp,
  recordLoginFailure,
} from "./security/login-rate-limit";
import { normalizePhone } from "./phone";
import {
  IMPERSONATION_TOKEN_TTL,
  consumeImpersonationCode,
} from "./security/impersonation";


@Public()
@Controller("api/auth")
export class AuthController {
  constructor(private readonly jwt: JwtService) {}

  @Post("login")
  async login(
    @Body()
    body: {
      tenantRef?: string;
      loginId?: string;
      email?: string;
      password?: string;
      rememberMe?: boolean;
    },
    @Req() req: Request,
  ) {
    const ip = clientIp(req);
    const account = `${body.tenantRef || ""}/${body.loginId || body.email || ""}`;
    try {
      assertLoginAllowed(ip, account);

      const tenantRef = body.tenantRef;
      const loginIdVal = body.loginId || body.email;
      const { password } = body;

      if (!loginIdVal || !password) {
        throw new HttpException(
          "ID đăng nhập và Mật khẩu là bắt buộc",
          HttpStatus.BAD_REQUEST,
        );
      }

      // Tìm salon theo SĐT hoặc tên/thương hiệu — khớp CHÍNH XÁC (không phân biệt hoa thường).
      // Không dùng "chứa chuỗi": nhập "Tóc" sẽ khớp mọi salon có chữ "Tóc" và gắn nhầm salon.
      let tenantIds: string[] | undefined;
      if (tenantRef && tenantRef.trim().length > 0) {
        const ref = tenantRef.trim().replace(/\s+/g, " ");
        const tenants = await prisma.tenant.findMany({
          where: {
            OR: [
              { phone: { in: [...new Set([ref, normalizePhone(ref)])] } },
              { name: { equals: ref, mode: "insensitive" } },
              { brandName: { equals: ref, mode: "insensitive" } },
            ],
            deletedAt: null,
          },
          select: { id: true },
          orderBy: { createdAt: "asc" },
        });

        if (tenants.length === 0) {
          throw new HttpException(
            "Cửa hàng / Thương hiệu không tồn tại",
            HttpStatus.NOT_FOUND,
          );
        }
        // Nhiều salon trùng tên: chọn đúng salon qua tài khoản + mật khẩu bên dưới
        tenantIds = tenants.map((t) => t.id);
      }

      // Query users matching loginId with role and permissions included in a single query
      const users = await prisma.user.findMany({
        where: {
          loginId: loginIdVal.toLowerCase().trim(),
          tenantId: tenantIds ? { in: tenantIds } : undefined,
          deletedAt: null,
        },
        include: {
          tenant: { select: { status: true, deletedAt: true } },
          role: {
            include: {
              permissions: {
                include: {
                  permission: true,
                },
              },
            },
          },
        },
      });

      if (users.length === 0) {
        throw new HttpException(
          "Tài khoản không tồn tại trong hệ thống",
          HttpStatus.UNAUTHORIZED,
        );
      }

      // Cùng loginId có thể tồn tại ở nhiều salon: chọn tài khoản khớp mật khẩu
      let fullUser: (typeof users)[number] | undefined;
      for (const u of users) {
        if (await verifyPassword(password, u.password)) {
          fullUser = u;
          break;
        }
      }
      if (!fullUser) {
        throw new HttpException(
          "Mật khẩu không chính xác",
          HttpStatus.UNAUTHORIZED,
        );
      }

      // Tài khoản cũ còn lưu mật khẩu dạng chữ thường: băm lại ngay
      if (!isPasswordHash(fullUser.password)) {
        await prisma.user.update({
          where: { id: fullUser.id },
          data: { password: await hashPassword(password) },
        });
      }

      if (fullUser.status !== "ACTIVE" && fullUser.status !== "SUSPENDED") {
        throw new HttpException("Tài khoản đã bị khóa", HttpStatus.FORBIDDEN);
      }
      if (fullUser.tenant.deletedAt) {
        throw new HttpException(
          "Salon không còn tồn tại trên hệ thống",
          HttpStatus.FORBIDDEN,
        );
      }

      clearLoginFailures(ip, account);
      const session = this.buildStaffSession(
        fullUser,
        body.rememberMe ? TOKEN_TTL.staffRemember : TOKEN_TTL.staff,
      );

      await writeAuditLog({
        req,
        actor: fullUser.name,
        role: fullUser.role?.name || session.role,
        action: `Đăng nhập thành công (Tài khoản: ${fullUser.loginId})`,
        tenantId: fullUser.tenantId,
        payload: { loginId: fullUser.loginId, tenantRef: body.tenantRef },
      });

      return session;
    } catch (error) {
      const status = error instanceof HttpException ? error.getStatus() : 500;
      if (status === HttpStatus.UNAUTHORIZED || status === HttpStatus.NOT_FOUND) {
        recordLoginFailure(ip, account);
      }
      await writeAuditLog({
        req,
        actor: "Khách vãng lai",
        role: "Guest",
        action: `Đăng nhập thất bại (Tài khoản: ${body.loginId || body.email || "?"})`,
        status: "FAILED",
        payload: {
          loginId: body.loginId || body.email,
          tenantRef: body.tenantRef,
          reason: (error as any).message,
        },
      });
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Đăng nhập thất bại: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /** Tạo access token + dữ liệu phiên cho nhân viên (dùng cho đăng nhập thường và đăng nhập thay) */
  private buildStaffSession(
    user: {
      id: string;
      name: string;
      email: string | null;
      loginId: string;
      tenantId: string;
      avatar: string | null;
      status: string;
      tenant: { status: string };
      role: { name: string; permissions: { permission: { slug: string } }[] } | null;
    },
    expiresIn: string,
    impersonatedBy?: string,
  ) {
    // Bảo đảm salon có đủ vai trò & quyền chuẩn (chạy nền để không làm chậm đăng nhập)
    ensureStandardRolesAndPermissions(user.tenantId).catch((err) => {
      console.error("Failed to ensure roles in background:", err);
    });

    let role: "ADMIN" | "MANAGER" | "CASHIER" | "EMPLOYEE" = "EMPLOYEE";
    const rName = user.role?.name.toUpperCase();
    if (rName === "ADMIN" || rName === "SUPER_ADMIN") role = "ADMIN";
    else if (rName === "MANAGER") role = "MANAGER";
    else if (rName === "CASHIER") role = "CASHIER";

    const payload: AuthPayload = {
      sub: user.id,
      kind: "staff",
      name: user.name,
      tenantId: user.tenantId,
      status: user.status,
      ...(impersonatedBy ? { impersonatedBy } : {}),
    };
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      loginId: user.loginId,
      role,
      tenantId: user.tenantId,
      avatar:
        user.avatar ||
        "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=100&q=80",
      permissions: user.role?.permissions.map((rp) => rp.permission.slug) || [],
      status: user.status,
      // Salon bị tạm ngưng: chủ và nhân viên chỉ được xem (guard chặn thao tác ghi)
      tenantStatus: user.tenant.status,
      impersonatedBy: impersonatedBy ?? null,
      accessToken: this.jwt.sign(payload, { expiresIn }),
    };
  }

  /**
   * Đổi mã đăng nhập thay (do Super Admin xin ở internal-admin) lấy phiên 30 phút dưới tên chủ salon.
   * Mã chỉ dùng được một lần, hết hạn sau 60 giây.
   */
  @Post("impersonate")
  async exchangeImpersonation(@Body() body: { code?: string }, @Req() req: Request) {
    const grant = body.code ? consumeImpersonationCode(body.code) : null;
    if (!grant) {
      throw new HttpException(
        "Mã đăng nhập thay không hợp lệ hoặc đã hết hạn, vui lòng thử lại từ trang Super Admin",
        HttpStatus.UNAUTHORIZED,
      );
    }
    const user = await prisma.user.findFirst({
      where: { id: grant.userId, tenantId: grant.tenantId, deletedAt: null, tenant: { deletedAt: null } },
      include: {
        tenant: { select: { status: true } },
        role: { include: { permissions: { include: { permission: true } } } },
      },
    });
    if (!user) {
      throw new HttpException("Tài khoản chủ salon không còn tồn tại", HttpStatus.NOT_FOUND);
    }

    const session = this.buildStaffSession(user, IMPERSONATION_TOKEN_TTL, grant.adminName);
    await writeAuditLog({
      req,
      actor: grant.adminName,
      role: "Super Admin",
      action: `Super Admin bắt đầu phiên đăng nhập thay chủ salon (Tài khoản: ${user.loginId})`,
      tenantId: user.tenantId,
      status: "WARN",
      payload: { loginId: user.loginId, expiresIn: IMPERSONATION_TOKEN_TTL },
    });
    return session;
  }

  // Đăng nhập Super Admin (internal-admin)
  @Post("admin/login")
  async adminLogin(
    @Body() body: { username?: string; password?: string },
    @Req() req: Request,
  ) {
    const ip = clientIp(req);
    const account = `admin/${body.username || ""}`;
    assertLoginAllowed(ip, account);

    const admin = body.username
      ? await prisma.sysAdmin.findUnique({
          where: { username: body.username.toLowerCase().trim() },
        })
      : null;
    const valid =
      !!admin && !!body.password && (await verifyPassword(body.password, admin.passwordHash));

    if (!admin || !valid) {
      recordLoginFailure(ip, account);
      await writeAuditLog({
        req,
        actor: "Khách vãng lai",
        role: "Guest",
        action: `Đăng nhập Super Admin thất bại (Tài khoản: ${body.username || "?"})`,
        status: "FAILED",
        payload: { username: body.username },
      });
      throw new HttpException(
        "Tên đăng nhập hoặc mật khẩu không chính xác",
        HttpStatus.UNAUTHORIZED,
      );
    }

    clearLoginFailures(ip, account);
    await prisma.sysAdmin.update({
      where: { id: admin.id },
      data: { lastLoginAt: new Date() },
    });
    await writeAuditLog({
      req,
      actor: admin.name,
      role: "Super Admin",
      action: "Đăng nhập Super Admin thành công",
      payload: { username: admin.username },
    });

    const payload: AuthPayload = { sub: admin.id, kind: "admin", name: admin.name };
    return {
      accessToken: this.jwt.sign(payload, { expiresIn: TOKEN_TTL.admin }),
      admin: { id: admin.id, username: admin.username, name: admin.name },
    };
  }
}
