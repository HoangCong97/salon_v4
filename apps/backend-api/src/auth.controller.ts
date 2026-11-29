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

      // Ensure all standard roles and permissions exist for this tenant (run in background to avoid blocking login latency)
      ensureStandardRolesAndPermissions(fullUser.tenantId).catch((err) => {
        console.error("Failed to ensure roles in background:", err);
      });

      // Map role name to standard frontend roles
      let mappedRole: "ADMIN" | "MANAGER" | "CASHIER" | "EMPLOYEE" = "EMPLOYEE";
      if (fullUser.role) {
        const rName = fullUser.role.name.toUpperCase();
        if (rName === "ADMIN" || rName === "SUPER_ADMIN") {
          mappedRole = "ADMIN";
        } else if (rName === "MANAGER") {
          mappedRole = "MANAGER";
        } else if (rName === "CASHIER") {
          mappedRole = "CASHIER";
        }
      }

      // Map all permissions assigned to this user's role
      const permissions =
        fullUser.role?.permissions.map((rp) => rp.permission.slug) || [];

      clearLoginFailures(ip, account);
      const payload: AuthPayload = {
        sub: fullUser.id,
        kind: "staff",
        name: fullUser.name,
        tenantId: fullUser.tenantId,
        status: fullUser.status,
      };
      const accessToken = this.jwt.sign(payload, {
        expiresIn: body.rememberMe ? TOKEN_TTL.staffRemember : TOKEN_TTL.staff,
      });

      await writeAuditLog({
        req,
        actor: fullUser.name,
        role: fullUser.role?.name || mappedRole,
        action: `Đăng nhập thành công (Tài khoản: ${fullUser.loginId})`,
        tenantId: fullUser.tenantId,
        payload: { loginId: fullUser.loginId, tenantRef: body.tenantRef },
      });

      return {
        id: fullUser.id,
        name: fullUser.name,
        email: fullUser.email,
        loginId: fullUser.loginId,
        role: mappedRole,
        tenantId: fullUser.tenantId,
        avatar:
          fullUser.avatar ||
          "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=100&q=80",
        permissions,
        status: fullUser.status,
        // Salon bị tạm ngưng: chủ và nhân viên chỉ được xem (guard chặn thao tác ghi)
        tenantStatus: fullUser.tenant.status,
        accessToken,
      };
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
