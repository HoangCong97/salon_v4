import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Req,
  HttpStatus,
  HttpException,
} from "@nestjs/common";
import { prisma } from "@salon/database";
import { TENANT_STATUSES } from "@salon/shared-types";
import { Request } from "express";
import { assertInList, isNotFound, isUniqueViolation } from "./prisma-errors";
import { computePlanPeriod, isPlanExpired, vnMonthKey, vnMonthStart } from "./saas-plan";
import { normalizePhone } from "./phone";
import { hashPassword, verifyPassword } from "./security/password";
import { invalidateTenantStatus } from "./security/tenant-status";
import { AuthPayload, adminActorName } from "./security/auth";
import { IMPERSONATION_CODE_TTL_MS, issueImpersonationCode } from "./security/impersonation";
import { ensureStandardRolesAndPermissions } from "./staff.controller";
import { NotificationGateway } from "./notification.gateway";
import { createNotification, writeAuditLog, AuditStatus } from "./system-log";

@Controller("api/super-admin")
export class SuperAdminController {
  constructor(private readonly notificationGateway: NotificationGateway) {}

  // Ghi nhật ký với tên Super Admin thật đang đăng nhập
  private async audit(
    req: Request,
    action: string,
    payload: Record<string, unknown>,
    tenantId?: string | null,
    status: AuditStatus = "SUCCESS",
  ) {
    return writeAuditLog({
      req,
      actor: await adminActorName(req as Request & { auth?: AuthPayload }),
      role: "Super Admin",
      action,
      payload,
      tenantId,
      status,
    });
  }

  // 1. GET DASHBOARD STATS
  @Get("dashboard/stats")
  async getDashboardStats() {
    try {
      const now = new Date();
      const [tenants, plans, totalBranches, totalBookings] = await Promise.all([
        prisma.tenant.findMany({
          where: { deletedAt: null },
          select: {
            status: true,
            planId: true,
            planExpiresAt: true,
            plan: { select: { price: true } },
          },
        }),
        prisma.saasPlan.findMany({
          where: { deletedAt: null },
          orderBy: { price: "asc" },
          select: { id: true, code: true, name: true },
        }),
        prisma.branch.count({ where: { deletedAt: null } }),
        prisma.booking.count({ where: { deletedAt: null } }),
      ]);

      let activeTenantsCount = 0;
      let suspendedTenantsCount = 0;
      let pendingTenantsCount = 0;
      let expiredTenantsCount = 0;
      let mrr = 0;
      // Phân bổ theo từng gói đang có (không gộp gói lạ vào "Free")
      const distribution = new Map<string, { code: string; name: string; count: number }>();
      distribution.set("FREE", { code: "FREE", name: "Dùng thử (Free)", count: 0 });
      for (const p of plans) distribution.set(p.id, { code: p.code, name: p.name, count: 0 });

      for (const t of tenants) {
        const expired = isPlanExpired(t.planExpiresAt, now);
        if (expired) expiredTenantsCount++;
        if (t.status === "ACTIVE") {
          activeTenantsCount++;
          // MRR: chỉ tính salon đang hoạt động và gói trả phí còn hạn
          if (t.plan && !expired) mrr += Number(t.plan.price);
        } else if (t.status === "SUSPENDED") {
          suspendedTenantsCount++;
        } else if (t.status === "PENDING") {
          pendingTenantsCount++;
        }
        const bucket = distribution.get(t.planId ?? "FREE") ?? distribution.get("FREE")!;
        bucket.count++;
      }

      // Doanh thu SaaS theo tháng (giờ VN): hóa đơn đã thanh toán, tính theo ngày duyệt
      const thisMonthStart = vnMonthStart(0, now);
      const lastMonthStart = vnMonthStart(-1, now);
      const historyStart = vnMonthStart(-5, now);
      const paidInvoices = await prisma.saasInvoice.findMany({
        where: {
          paymentStatus: "PAID",
          deletedAt: null,
          updatedAt: { gte: historyStart },
        },
        select: { amount: true, updatedAt: true },
      });
      const mrrHistory = Array.from({ length: 6 }, (_, i) => {
        const start = vnMonthStart(i - 5, now);
        const key = vnMonthKey(start);
        return { month: key, label: `T${Number(key.slice(5))}`, revenue: 0 };
      });
      let thisMonthRevenue = 0;
      let lastMonthRevenue = 0;
      for (const inv of paidInvoices) {
        const amount = Number(inv.amount);
        const bucket = mrrHistory.find((m) => m.month === vnMonthKey(inv.updatedAt));
        if (bucket) bucket.revenue += amount;
        if (inv.updatedAt >= thisMonthStart) thisMonthRevenue += amount;
        else if (inv.updatedAt >= lastMonthStart) lastMonthRevenue += amount;
      }
      const mrrGrowth =
        lastMonthRevenue > 0
          ? Math.round(((thisMonthRevenue - lastMonthRevenue) / lastMonthRevenue) * 1000) / 10
          : null;

      // Thời gian backend chạy liên tục kể từ lần khởi động gần nhất
      const uptimeSeconds = Math.floor(process.uptime());
      const days = Math.floor(uptimeSeconds / 86400);
      const hours = Math.floor((uptimeSeconds % 86400) / 3600);
      const minutes = Math.floor((uptimeSeconds % 3600) / 60);
      const uptime =
        days > 0
          ? `${days} ngày ${hours} giờ`
          : hours > 0
            ? `${hours} giờ ${minutes} phút`
            : `${minutes} phút`;

      return {
        mrr,
        mrrGrowth,
        mrrHistory,
        thisMonthRevenue,
        lastMonthRevenue,
        startedAt: new Date(Date.now() - uptimeSeconds * 1000).toISOString(),
        totalTenants: tenants.length,
        activeTenants: activeTenantsCount,
        suspendedTenants: suspendedTenantsCount,
        pendingTenants: pendingTenantsCount,
        expiredTenants: expiredTenantsCount,
        totalBranches,
        totalBookings,
        plansDistribution: [...distribution.values()],
        uptime,
      };
    } catch (error) {
      throw new HttpException(
        `Không tải được thống kê: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 1b. TÌNH TRẠNG HỆ THỐNG: chỉ báo những gì kiểm tra được thật.
  // SMS / Email / cổng thanh toán chưa được backend sử dụng → báo "Chưa tích hợp", không giả trạng thái.
  @Get("dashboard/health")
  async getDashboardHealth() {
    return {
      database: await this.checkDatabase(),
      integrations: [
        { key: "sms", name: "Gửi SMS", status: "NOT_INTEGRATED" },
        { key: "email", name: "Gửi Email", status: "NOT_INTEGRATED" },
        { key: "payment", name: "Cổng thanh toán online", status: "NOT_INTEGRATED" },
      ],
    };
  }

  @Get("dashboard/health/database")
  async getDatabaseHealth() {
    return this.checkDatabase();
  }

  private async checkDatabase(): Promise<{ status: "UP" | "DOWN"; latency: number }> {
    const start = Date.now();
    try {
      await prisma.$queryRaw`SELECT 1`;
      return { status: "UP", latency: Date.now() - start };
    } catch {
      return { status: "DOWN", latency: Date.now() - start };
    }
  }

  // 2. GET ALL SAAS PLANS (kèm số salon đang dùng để biết gói nào xóa được)
  @Get("plans")
  async getPlans() {
    try {
      const plans = await prisma.saasPlan.findMany({
        where: { deletedAt: null },
        orderBy: { price: "asc" },
        include: { _count: { select: { tenants: { where: { deletedAt: null } } } } },
      });
      return plans.map(({ _count, ...p }) => ({ ...p, tenantCount: _count.tenants }));
    } catch (error) {
      throw new HttpException(
        `Không tải được danh sách gói: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /** Kiểm tra dữ liệu gói. `partial` = cho phép bỏ trống trường (khi sửa) */
  private parsePlanInput(
    body: {
      name?: unknown;
      price?: unknown;
      maxBranches?: unknown;
      maxStaff?: unknown;
      features?: unknown;
    },
    partial: boolean,
  ) {
    const data: {
      name?: string;
      price?: number;
      maxBranches?: number;
      maxStaff?: number;
      features?: string[];
    } = {};

    if (body.name !== undefined || !partial) {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!name) throw new HttpException("Tên gói là bắt buộc", HttpStatus.BAD_REQUEST);
      data.name = name;
    }
    if (body.price !== undefined || !partial) {
      const price = Number(body.price);
      if (!Number.isFinite(price) || price < 0 || !Number.isInteger(price)) {
        throw new HttpException("Giá gói phải là số nguyên ≥ 0", HttpStatus.BAD_REQUEST);
      }
      data.price = price;
    }
    // Hạn mức: số nguyên ≥ 1, hoặc -1 / "Không giới hạn" = không giới hạn
    const parseLimit = (value: unknown, label: string) => {
      if (typeof value === "string" && value.includes("Không giới hạn")) return -1;
      const n = Number(value);
      if (!Number.isInteger(n) || (n < 1 && n !== -1)) {
        throw new HttpException(
          `${label} phải là số nguyên ≥ 1 (hoặc -1 = không giới hạn)`,
          HttpStatus.BAD_REQUEST,
        );
      }
      return n;
    };
    if (body.maxBranches !== undefined || !partial) {
      data.maxBranches = parseLimit(body.maxBranches, "Số chi nhánh tối đa");
    }
    if (body.maxStaff !== undefined || !partial) {
      data.maxStaff = parseLimit(body.maxStaff, "Số nhân viên tối đa");
    }
    if (body.features !== undefined) {
      if (!Array.isArray(body.features) || body.features.some((f) => typeof f !== "string")) {
        throw new HttpException("Danh sách tính năng không hợp lệ", HttpStatus.BAD_REQUEST);
      }
      data.features = (body.features as string[]).map((f) => f.trim()).filter(Boolean);
    }
    return data;
  }

  // 2b. TẠO GÓI MỚI
  @Post("plans")
  async createPlan(
    @Body()
    body: {
      name?: string;
      code?: string;
      price?: number;
      maxBranches?: unknown;
      maxStaff?: unknown;
      features?: string[];
    },
    @Req() req: Request,
  ) {
    try {
      const code = (body.code || "").trim().toUpperCase();
      if (!/^[A-Z0-9_]{2,30}$/.test(code)) {
        throw new HttpException(
          "Mã gói chỉ gồm chữ in hoa, số, gạch dưới (2–30 ký tự)",
          HttpStatus.BAD_REQUEST,
        );
      }
      if (code === "FREE") {
        throw new HttpException(
          'Mã "FREE" dành cho gói dùng thử, vui lòng chọn mã khác',
          HttpStatus.BAD_REQUEST,
        );
      }
      const data = this.parsePlanInput(body, false);
      const plan = await prisma.saasPlan.create({
        data: {
          code,
          name: data.name!,
          price: data.price!,
          maxBranches: data.maxBranches!,
          maxStaff: data.maxStaff!,
          features: data.features ?? [],
        },
      });
      await this.audit(req, `Tạo gói dịch vụ mới ${plan.name} (${plan.code})`, { planId: plan.id, code }, null, "WARN");
      return { ...plan, tenantCount: 0 };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if (isUniqueViolation(error)) {
        throw new HttpException(
          "Mã gói đã tồn tại (kể cả gói đã xóa), vui lòng chọn mã khác",
          HttpStatus.CONFLICT,
        );
      }
      throw new HttpException(
        `Không tạo được gói: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 3. UPDATE SAAS PLAN QUOTAS & PRICE
  @Put("plans/:id")
  async updatePlan(
    @Param("id") id: string,
    @Body()
    body: {
      name?: string;
      price?: number;
      maxBranches?: unknown;
      maxStaff?: unknown;
      features?: string[];
    },
    @Req() req: Request,
  ) {
    try {
      const data = this.parsePlanInput(body, true);
      const existing = await prisma.saasPlan.findFirst({ where: { id, deletedAt: null } });
      if (!existing) {
        throw new HttpException("Không tìm thấy gói dịch vụ", HttpStatus.NOT_FOUND);
      }
      const updatedPlan = await prisma.saasPlan.update({ where: { id }, data });
      await this.audit(
        req,
        `Cập nhật giá & hạn mức gói ${updatedPlan.name}`,
        { planId: id, ...data },
        null,
        "WARN",
      );
      return updatedPlan;
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Không cập nhật được gói: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 3b. XÓA GÓI (xóa mềm) — chỉ khi không còn salon nào dùng
  @Delete("plans/:id")
  async deletePlan(@Param("id") id: string, @Req() req: Request) {
    try {
      const plan = await prisma.saasPlan.findFirst({ where: { id, deletedAt: null } });
      if (!plan) {
        throw new HttpException("Không tìm thấy gói dịch vụ", HttpStatus.NOT_FOUND);
      }
      const inUse = await prisma.tenant.count({ where: { planId: id, deletedAt: null } });
      if (inUse > 0) {
        throw new HttpException(
          `Còn ${inUse} salon đang dùng gói này, hãy chuyển các salon sang gói khác trước khi xóa`,
          HttpStatus.CONFLICT,
        );
      }
      await prisma.saasPlan.update({ where: { id }, data: { deletedAt: new Date() } });
      await this.audit(req, `Xóa gói dịch vụ ${plan.name} (${plan.code})`, { planId: id }, null, "WARN");
      return { id };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Không xóa được gói: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 4. GET ALL TENANTS
  @Get("tenants")
  async getTenants() {
    try {
      const tenantsList = await prisma.tenant.findMany({
        where: { deletedAt: null },
        include: this.tenantInclude,
        orderBy: { createdAt: "desc" },
      });
      return tenantsList.map((t) => this.toTenantDto(t));
    } catch (error) {
      throw new HttpException(
        `Failed to fetch tenants: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 5. CREATE NEW TENANT (SALON) — kèm tài khoản đăng nhập của chủ salon
  // Chủ salon đăng nhập tenant-portal bằng: Cửa hàng = SĐT salon, ID đăng nhập = SĐT, mật khẩu do admin nhập.
  @Post("tenants")
  async createTenant(
    @Body()
    body: {
      name?: string;
      owner?: string;
      phone?: string;
      email?: string;
      plan?: string;
      address?: string;
      password?: string;
    },
    @Req() req: Request,
  ) {
    let createdTenantId: string | null = null;
    try {
      const name = body.name?.trim();
      const owner = body.owner?.trim();
      const phone = normalizePhone(body.phone?.trim() || "");
      const email = body.email?.trim() || null;
      const address = body.address?.trim() || null;
      const password = body.password || "";

      if (!name || !owner || !phone) {
        throw new HttpException(
          "Tên salon, tên chủ sở hữu và số điện thoại là bắt buộc",
          HttpStatus.BAD_REQUEST,
        );
      }
      if (!/^0\d{8,10}$/.test(phone)) {
        throw new HttpException("Số điện thoại không hợp lệ", HttpStatus.BAD_REQUEST);
      }
      if (password.length < 6) {
        throw new HttpException(
          "Mật khẩu của chủ salon phải có ít nhất 6 ký tự",
          HttpStatus.BAD_REQUEST,
        );
      }

      // "FREE" (hoặc để trống) = dùng thử, không gắn gói; mã khác phải là gói đang có
      const planCode = (body.plan || "FREE").trim().toUpperCase();
      const plan =
        planCode === "FREE"
          ? null
          : await prisma.saasPlan.findFirst({
              where: { code: planCode, deletedAt: null },
            });
      if (planCode !== "FREE" && !plan) {
        throw new HttpException(
          `Gói cước "${planCode}" không tồn tại`,
          HttpStatus.BAD_REQUEST,
        );
      }

      // SĐT salon dùng để đăng nhập nên không được trùng với salon khác
      const duplicate = await prisma.tenant.findFirst({
        where: { phone, deletedAt: null },
        select: { name: true },
      });
      if (duplicate) {
        throw new HttpException(
          `Số điện thoại này đã được dùng cho salon "${duplicate.name}"`,
          HttpStatus.CONFLICT,
        );
      }

      // Dùng thử / gói trả phí theo quy tắc chung (saas-plan.ts)
      const period = computePlanPeriod(plan);

      const passwordHash = await hashPassword(password);

      const { tenant, ownerUser } = await prisma.$transaction(async (tx) => {
        const tenant = await tx.tenant.create({
          data: {
            name,
            ownerName: owner,
            phone,
            email,
            address,
            status: "ACTIVE",
            ...period,
          },
          include: { plan: true },
        });

        // Chi nhánh mặc định cho salon mới
        const branch = await tx.branch.create({
          data: {
            tenantId: tenant.id,
            name: `${name} - Chi nhánh Trụ Sở`,
            phone,
            email,
            address,
          },
        });

        const ownerUser = await tx.user.create({
          data: {
            tenantId: tenant.id,
            name: owner,
            loginId: phone.toLowerCase(),
            email: email ? email.toLowerCase() : null,
            phone,
            password: passwordHash,
            status: "ACTIVE",
          },
        });
        await tx.userSetting.create({
          data: { userId: ownerUser.id, theme: "light", language: "vi" },
        });
        await tx.userBranch.create({
          data: { userId: ownerUser.id, branchId: branch.id },
        });

        return { tenant, ownerUser };
      });
      createdTenantId = tenant.id;

      // Tạo vai trò & quyền chuẩn rồi gán chủ salon làm Admin
      const roles = await ensureStandardRolesAndPermissions(tenant.id);
      const adminRole = roles.find((r) => r.name.toLowerCase() === "admin");
      if (!adminRole) {
        throw new Error("Không tạo được vai trò Admin cho salon");
      }
      await prisma.user.update({
        where: { id: ownerUser.id },
        data: { roleId: adminRole.id },
      });
      createdTenantId = null;

      // Emit WebSocket event
      this.notificationGateway.broadcast("tenant.created", {
        id: tenant.id,
        name: tenant.name,
        owner: tenant.ownerName,
        phone: tenant.phone,
        email: tenant.email,
        planCode: tenant.plan ? tenant.plan.code : "FREE",
        createdAt: tenant.createdAt.toISOString(),
      });

      await this.audit(
        req,
        `Tạo salon mới "${tenant.name}" kèm tài khoản chủ salon`,
        {
          tenantId: tenant.id,
          plan: planCode,
          owner,
          ownerLoginId: ownerUser.loginId,
        },
        tenant.id,
      );
      await createNotification(this.notificationGateway, {
        type: "tenant.created",
        message: `Salon '${tenant.name}' vừa được tạo với gói ${tenant.plan ? tenant.plan.name : "Free"}.`,
      });

      return {
        id: tenant.id,
        name: tenant.name,
        owner: tenant.ownerName,
        phone: tenant.phone,
        email: tenant.email,
        address: tenant.address,
        status: tenant.status,
        plan: tenant.plan ? tenant.plan.code : "FREE",
        branchesCount: 1,
        createdAt: tenant.createdAt.toISOString(),
        ownerLoginId: ownerUser.loginId,
      };
    } catch (error) {
      // Gán vai trò lỗi sau khi đã tạo salon: xóa hẳn để admin tạo lại, không để salon thiếu quyền
      if (createdTenantId) {
        await prisma.tenant
          .delete({ where: { id: createdTenantId } })
          .catch((e) => console.error("Không dọn được salon tạo dở:", e));
      }
      if (error instanceof HttpException) throw error;
      if (isUniqueViolation(error)) {
        throw new HttpException(
          "Thông tin salon / tài khoản bị trùng, vui lòng kiểm tra lại",
          HttpStatus.CONFLICT,
        );
      }
      throw new HttpException(
        `Không tạo được salon: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /** Salon chưa xóa; không có thì 404 */
  private async requireTenant(id: string) {
    const tenant = await prisma.tenant.findFirst({ where: { id, deletedAt: null } });
    if (!tenant) {
      throw new HttpException("Không tìm thấy salon", HttpStatus.NOT_FOUND);
    }
    return tenant;
  }

  private tenantInclude = {
    plan: true,
    _count: { select: { branches: { where: { deletedAt: null } } } },
  } as const;

  /** Dữ liệu salon trả về cho internal-admin (planStatus = EXPIRED khi đã quá hạn) */
  private toTenantDto(t: {
    id: string;
    name: string;
    ownerName: string | null;
    phone: string | null;
    email: string | null;
    address: string | null;
    status: string;
    planStatus: string;
    planStartedAt: Date | null;
    planExpiresAt: Date | null;
    createdAt: Date;
    plan: { code: string; name: string } | null;
    _count: { branches: number };
  }) {
    return {
      id: t.id,
      name: t.name,
      owner: t.ownerName || "Chưa thiết lập",
      phone: t.phone || "",
      email: t.email || "",
      address: t.address || "",
      status: t.status,
      plan: t.plan ? t.plan.code : "FREE",
      planName: t.plan ? t.plan.name : "Dùng thử (Free)",
      planStatus: isPlanExpired(t.planExpiresAt) ? "EXPIRED" : t.planStatus,
      planStartedAt: t.planStartedAt ? t.planStartedAt.toISOString() : null,
      planExpiresAt: t.planExpiresAt ? t.planExpiresAt.toISOString() : null,
      branchesCount: t._count.branches,
      createdAt: t.createdAt.toISOString(),
    };
  }

  // 6. TOGGLE TENANT STATUS (ACTIVE / SUSPENDED)
  @Put("tenants/:id/status")
  async toggleTenantStatus(
    @Param("id") id: string,
    @Body() body: { status: string },
    @Req() req: Request,
  ) {
    try {
      const status = assertInList(body.status, TENANT_STATUSES, "Trạng thái salon");
      await this.requireTenant(id);
      const updated = await prisma.tenant.update({
        where: { id },
        data: { status, updatedAt: new Date() },
        include: this.tenantInclude,
      });

      invalidateTenantStatus(id);
      this.notificationGateway.broadcast(
        "tenant.status-updated",
        { id: updated.id, name: updated.name, status: updated.status },
        updated.id,
      );

      const suspended = updated.status === "SUSPENDED";
      await this.audit(
        req,
        `${suspended ? "Tạm ngưng" : "Kích hoạt"} salon "${updated.name}"`,
        { tenantId: id, status: updated.status },
        id,
        suspended ? "WARN" : "SUCCESS",
      );
      await createNotification(this.notificationGateway, {
        tenantId: id,
        type: "tenant.status-updated",
        message: suspended
          ? "Tài khoản salon đã bị tạm ngưng. Vui lòng liên hệ bộ phận hỗ trợ."
          : "Tài khoản salon đã được kích hoạt trở lại.",
      });

      return this.toTenantDto(updated);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Không đổi được trạng thái salon: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 7. ĐỔI GÓI THỦ CÔNG — đặt lại trạng thái & hạn gói theo quy tắc chung (saas-plan.ts)
  @Put("tenants/:id/plan")
  async changeTenantPlan(
    @Param("id") id: string,
    @Body() body: { planCode?: string },
    @Req() req: Request,
  ) {
    try {
      const planCode = (body.planCode || "").trim().toUpperCase();
      if (!planCode) {
        throw new HttpException("Vui lòng chọn gói", HttpStatus.BAD_REQUEST);
      }
      const plan =
        planCode === "FREE"
          ? null
          : await prisma.saasPlan.findFirst({ where: { code: planCode, deletedAt: null } });
      if (planCode !== "FREE" && !plan) {
        throw new HttpException("Không tìm thấy gói dịch vụ", HttpStatus.NOT_FOUND);
      }

      const current = await this.requireTenant(id);
      const period = computePlanPeriod(plan, current);
      const updated = await prisma.tenant.update({
        where: { id },
        data: { ...period, updatedAt: new Date() },
        include: this.tenantInclude,
      });
      invalidateTenantStatus(id);

      this.notificationGateway.broadcast(
        "tenant.plan-changed",
        { id: updated.id, name: updated.name, planCode: updated.plan ? updated.plan.code : "FREE" },
        updated.id,
      );

      const planName = plan ? plan.name : "Dùng thử (Free)";
      await this.audit(
        req,
        `Đổi gói của salon "${updated.name}" sang ${planName}`,
        { tenantId: id, planCode, planExpiresAt: period.planExpiresAt.toISOString() },
        id,
      );
      await createNotification(this.notificationGateway, {
        tenantId: id,
        type: "tenant.plan-changed",
        message: `Gói dịch vụ của salon đã được chuyển sang ${planName}.`,
      });

      return this.toTenantDto(updated);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Không đổi được gói: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 8. GET ALL SAAS BILLING INVOICES
  @Get("invoices")
  async getInvoices() {
    try {
      const invoicesList = await prisma.saasInvoice.findMany({
        where: { deletedAt: null },
        include: { tenant: true, plan: true },
        orderBy: { createdAt: "desc" },
      });

      return invoicesList.map((inv) => ({
        id: inv.invoiceNumber,
        dbId: inv.id,
        tenantId: inv.tenantId,
        salonName: inv.tenant.name,
        planName: inv.plan ? inv.plan.name.replace(/^Gói\s+/i, "") : "Free",
        amount: Number(inv.amount),
        date: inv.createdAt.toISOString(),
        status: inv.paymentStatus,
        paymentMethod: inv.paymentMethod ?? null,
      }));
    } catch (error) {
      throw new HttpException(
        `Không tải được danh sách hóa đơn: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  private toInvoiceDto(inv: {
    invoiceNumber: string;
    id: string;
    tenantId: string;
    tenant: { name: string };
    plan: { name: string } | null;
    amount: unknown;
    createdAt: Date;
    paymentStatus: string;
    paymentMethod: string | null;
  }) {
    return {
      id: inv.invoiceNumber,
      dbId: inv.id,
      tenantId: inv.tenantId,
      salonName: inv.tenant.name,
      planName: inv.plan ? inv.plan.name : "Free",
      amount: Number(inv.amount),
      date: inv.createdAt.toISOString(),
      status: inv.paymentStatus,
      paymentMethod: inv.paymentMethod ?? null,
    };
  }

  /** Hóa đơn theo số (INV-SAAS-...), phải đang chờ duyệt */
  private async requirePendingInvoice(invoiceNumber: string) {
    const inv = await prisma.saasInvoice.findFirst({
      where: { invoiceNumber, deletedAt: null },
    });
    if (!inv) {
      throw new HttpException("Không tìm thấy hóa đơn", HttpStatus.NOT_FOUND);
    }
    if (inv.paymentStatus !== "PENDING") {
      throw new HttpException(
        `Hóa đơn đã ở trạng thái ${inv.paymentStatus}, không thể xử lý lại`,
        HttpStatus.CONFLICT,
      );
    }
    return inv;
  }

  // 9. DUYỆT THANH TOÁN HÓA ĐƠN GÓI
  @Put("invoices/:id/approve")
  async approveInvoice(@Param("id") id: string, @Req() req: Request) {
    try {
      const inv = await this.requirePendingInvoice(id);
      const tenant = await prisma.tenant.findUnique({ where: { id: inv.tenantId } });
      const plan = inv.planId
        ? await prisma.saasPlan.findUnique({ where: { id: inv.planId } })
        : null;

      // Đổi trạng thái có điều kiện để hai lần bấm đồng thời không cùng gia hạn
      const claimed = await prisma.saasInvoice.updateMany({
        where: { id: inv.id, paymentStatus: "PENDING" },
        data: { paymentStatus: "PAID", updatedAt: new Date() },
      });
      if (claimed.count === 0) {
        throw new HttpException("Hóa đơn vừa được xử lý ở nơi khác", HttpStatus.CONFLICT);
      }

      // Gia hạn gói: cùng gói còn hạn thì cộng dồn; salon đang tạm ngưng thì mở lại
      const reactivated = !!plan && tenant?.status === "SUSPENDED";
      if (plan && tenant) {
        const period = computePlanPeriod(plan, tenant);
        await prisma.tenant.update({
          where: { id: tenant.id },
          data: {
            ...period,
            ...(reactivated ? { status: "ACTIVE" } : {}),
            updatedAt: new Date(),
          },
        });
        invalidateTenantStatus(tenant.id);
      }

      const updated = await prisma.saasInvoice.findUniqueOrThrow({
        where: { id: inv.id },
        include: { tenant: true, plan: true },
      });

      if (reactivated) {
        this.notificationGateway.broadcast(
          "tenant.status-updated",
          { id: updated.tenantId, name: updated.tenant.name, status: "ACTIVE" },
          updated.tenantId,
        );
        await this.audit(
          req,
          `Kích hoạt lại salon "${updated.tenant.name}" sau khi duyệt hóa đơn ${updated.invoiceNumber}`,
          { tenantId: updated.tenantId, invoiceId: updated.invoiceNumber, status: "ACTIVE" },
          updated.tenantId,
        );
      }

      const dto = this.toInvoiceDto(updated);
      this.notificationGateway.broadcast("invoice.approved", dto, updated.tenantId);

      const planName = updated.plan ? updated.plan.name : "Free";
      await this.audit(
        req,
        `Duyệt thanh toán hóa đơn ${updated.invoiceNumber}`,
        {
          invoiceId: updated.invoiceNumber,
          salonName: updated.tenant.name,
          amount: Number(updated.amount),
          planExpiresAt: updated.tenant.planExpiresAt?.toISOString() ?? null,
        },
        updated.tenantId,
      );
      await createNotification(this.notificationGateway, {
        tenantId: updated.tenantId,
        type: "invoice.approved",
        message: reactivated
          ? `Thanh toán hóa đơn ${updated.invoiceNumber} đã được duyệt. ${planName} đã được kích hoạt và salon đã hoạt động trở lại.`
          : `Thanh toán hóa đơn ${updated.invoiceNumber} đã được duyệt. ${planName} đã được kích hoạt.`,
      });
      await createNotification(this.notificationGateway, {
        type: "invoice.approved",
        message: `Thanh toán gia hạn thành công từ '${updated.tenant.name}' (${planName}).`,
      });

      return dto;
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Không duyệt được hóa đơn: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 9b. TỪ CHỐI / HỦY HÓA ĐƠN ĐANG CHỜ DUYỆT
  @Put("invoices/:id/cancel")
  async cancelInvoice(
    @Param("id") id: string,
    @Body() body: { reason?: string },
    @Req() req: Request,
  ) {
    try {
      const inv = await this.requirePendingInvoice(id);
      const reason = body.reason?.trim().slice(0, 300) || "";
      const claimed = await prisma.saasInvoice.updateMany({
        where: { id: inv.id, paymentStatus: "PENDING" },
        data: { paymentStatus: "CANCELLED", updatedAt: new Date() },
      });
      if (claimed.count === 0) {
        throw new HttpException("Hóa đơn vừa được xử lý ở nơi khác", HttpStatus.CONFLICT);
      }
      const updated = await prisma.saasInvoice.findUniqueOrThrow({
        where: { id: inv.id },
        include: { tenant: true, plan: true },
      });

      const dto = this.toInvoiceDto(updated);
      this.notificationGateway.broadcast("invoice.cancelled", dto, updated.tenantId);
      await this.audit(
        req,
        `Từ chối hóa đơn ${updated.invoiceNumber} của salon "${updated.tenant.name}"`,
        { invoiceId: updated.invoiceNumber, reason },
        updated.tenantId,
        "WARN",
      );
      await createNotification(this.notificationGateway, {
        tenantId: updated.tenantId,
        type: "invoice.cancelled",
        message: `Yêu cầu thanh toán hóa đơn ${updated.invoiceNumber} đã bị từ chối${reason ? `: ${reason}` : ""}. Vui lòng liên hệ bộ phận hỗ trợ nếu cần.`,
      });
      return dto;
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Không từ chối được hóa đơn: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 10. SỬA THÔNG TIN SALON — SĐT là ô "Cửa hàng" khi đăng nhập nên phải hợp lệ và không trùng
  @Put("tenants/:id")
  async updateTenant(
    @Param("id") id: string,
    @Body()
    body: {
      name?: string;
      owner?: string;
      phone?: string;
      email?: string;
      address?: string;
    },
    @Req() req: Request,
  ) {
    try {
      const name = body.name?.trim();
      const owner = body.owner?.trim();
      const phone = normalizePhone(body.phone?.trim() || "");
      if (!name || !owner || !phone) {
        throw new HttpException(
          "Tên salon, tên chủ sở hữu và số điện thoại là bắt buộc",
          HttpStatus.BAD_REQUEST,
        );
      }
      if (!/^0\d{8,10}$/.test(phone)) {
        throw new HttpException("Số điện thoại không hợp lệ", HttpStatus.BAD_REQUEST);
      }
      const current = await this.requireTenant(id);
      const duplicate = await prisma.tenant.findFirst({
        where: { phone, deletedAt: null, id: { not: id } },
        select: { name: true },
      });
      if (duplicate) {
        throw new HttpException(
          `Số điện thoại này đã được dùng cho salon "${duplicate.name}"`,
          HttpStatus.CONFLICT,
        );
      }

      const updated = await prisma.tenant.update({
        where: { id },
        data: {
          name,
          ownerName: owner,
          phone,
          email: body.email?.trim() || null,
          address: body.address?.trim() || null,
          updatedAt: new Date(),
        },
        include: this.tenantInclude,
      });

      const phoneChanged = normalizePhone(current.phone || "") !== phone;
      await this.audit(
        req,
        `Cập nhật thông tin salon "${updated.name}"${phoneChanged ? ` (đổi SĐT ${current.phone || "—"} → ${phone})` : ""}`,
        { tenantId: id, name, owner, phone, email: updated.email, address: updated.address },
        id,
        phoneChanged ? "WARN" : "SUCCESS",
      );

      return { ...this.toTenantDto(updated), phoneChanged };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Không cập nhật được salon: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 11. DELETE TENANT (SOFT DELETE)
  @Delete("tenants/:id")
  async deleteTenant(@Param("id") id: string, @Req() req: Request) {
    try {
      await this.requireTenant(id);
      const deleted = await prisma.tenant.update({
        where: { id },
        data: { deletedAt: new Date(), updatedAt: new Date() },
      });
      invalidateTenantStatus(id);
      this.notificationGateway.broadcast("tenant.deleted", { id, name: deleted.name }, id);
      await this.audit(req, `Xóa salon "${deleted.name}"`, { tenantId: id }, id, "WARN");
      await createNotification(this.notificationGateway, {
        type: "tenant.deleted",
        message: `Salon '${deleted.name}' đã bị xóa khỏi hệ thống.`,
      });
      return { id };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if (isNotFound(error)) {
        throw new HttpException("Không tìm thấy salon", HttpStatus.NOT_FOUND);
      }
      throw new HttpException(
        `Không xóa được salon: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /** Chủ salon = tài khoản vai trò Admin tạo sớm nhất của salon */
  private findOwnerAccount(tenantId: string) {
    return prisma.user.findFirst({
      where: {
        tenantId,
        deletedAt: null,
        role: { name: { equals: "admin", mode: "insensitive" }, deletedAt: null },
      },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, loginId: true, status: true },
    });
  }

  // 11b. XEM TÀI KHOẢN ĐĂNG NHẬP CỦA CHỦ SALON
  @Get("tenants/:id/owner-account")
  async getOwnerAccount(@Param("id") id: string) {
    try {
      const tenant = await prisma.tenant.findFirst({
        where: { id, deletedAt: null },
        select: { phone: true },
      });
      if (!tenant) {
        throw new HttpException("Không tìm thấy salon", HttpStatus.NOT_FOUND);
      }
      const account = await this.findOwnerAccount(id);
      return {
        exists: !!account,
        account,
        tenantRef: tenant.phone,
        suggestedLoginId: tenant.phone ? normalizePhone(tenant.phone) : "",
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Không tải được tài khoản chủ salon: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 11c. TẠO TÀI KHOẢN CHỦ SALON (salon cũ chưa có) HOẶC ĐẶT LẠI MẬT KHẨU
  @Put("tenants/:id/owner-account")
  async setOwnerAccount(
    @Param("id") id: string,
    @Body() body: { password?: string; loginId?: string },
    @Req() req: Request,
  ) {
    try {
      const password = body.password || "";
      if (password.length < 6) {
        throw new HttpException(
          "Mật khẩu phải có ít nhất 6 ký tự",
          HttpStatus.BAD_REQUEST,
        );
      }

      const tenant = await prisma.tenant.findFirst({
        where: { id, deletedAt: null },
        include: { branches: { where: { deletedAt: null }, select: { id: true } } },
      });
      if (!tenant) {
        throw new HttpException("Không tìm thấy salon", HttpStatus.NOT_FOUND);
      }

      const passwordHash = await hashPassword(password);
      const existing = await this.findOwnerAccount(id);

      // Đã có tài khoản chủ: chỉ đặt lại mật khẩu
      if (existing) {
        await prisma.user.update({
          where: { id: existing.id },
          data: { password: passwordHash },
        });
        await this.audit(
          req,
          `Đặt lại mật khẩu chủ salon "${tenant.name}" (Tài khoản: ${existing.loginId})`,
          { tenantId: id, loginId: existing.loginId },
          id,
          "WARN",
        );
        return { created: false, account: existing, tenantRef: tenant.phone };
      }

      // Chưa có: tạo tài khoản chủ, ID đăng nhập mặc định là SĐT salon
      const loginId = (body.loginId?.trim() || normalizePhone(tenant.phone || ""))
        .toLowerCase()
        .trim();
      if (!loginId) {
        throw new HttpException(
          "Salon chưa có số điện thoại, vui lòng nhập ID đăng nhập",
          HttpStatus.BAD_REQUEST,
        );
      }
      const taken = await prisma.user.findFirst({
        where: { tenantId: id, loginId, deletedAt: null },
        select: { name: true },
      });
      if (taken) {
        throw new HttpException(
          `ID đăng nhập "${loginId}" đã thuộc về nhân viên "${taken.name}" của salon này`,
          HttpStatus.CONFLICT,
        );
      }

      const roles = await ensureStandardRolesAndPermissions(id);
      const adminRole = roles.find((r) => r.name.toLowerCase() === "admin");
      if (!adminRole) {
        throw new Error("Không tạo được vai trò Admin cho salon");
      }

      const account = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            tenantId: id,
            roleId: adminRole.id,
            name: tenant.ownerName || tenant.name,
            loginId,
            email: tenant.email ? tenant.email.toLowerCase() : null,
            phone: tenant.phone,
            password: passwordHash,
            status: "ACTIVE",
          },
          select: { id: true, name: true, loginId: true, status: true },
        });
        await tx.userSetting.create({
          data: { userId: user.id, theme: "light", language: "vi" },
        });
        if (tenant.branches.length > 0) {
          await tx.userBranch.createMany({
            data: tenant.branches.map((b) => ({ userId: user.id, branchId: b.id })),
          });
        }
        return user;
      });

      await this.audit(
        req,
        `Tạo tài khoản chủ salon "${tenant.name}" (Tài khoản: ${account.loginId})`,
        { tenantId: id, loginId: account.loginId },
        id,
      );
      return { created: true, account, tenantRef: tenant.phone };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if (isUniqueViolation(error)) {
        throw new HttpException(
          "ID đăng nhập đã tồn tại trong salon này",
          HttpStatus.CONFLICT,
        );
      }
      throw new HttpException(
        `Không cập nhật được tài khoản chủ salon: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 11d. ĐĂNG NHẬP THAY CHỦ SALON: cấp mã dùng một lần (60 giây) để mở tenant-portal
  @Post("tenants/:id/impersonate")
  async impersonateOwner(@Param("id") id: string, @Req() req: Request) {
    try {
      const tenant = await this.requireTenant(id);
      const owner = await this.findOwnerAccount(id);
      if (!owner) {
        throw new HttpException(
          "Salon chưa có tài khoản chủ salon, hãy tạo tài khoản trước",
          HttpStatus.CONFLICT,
        );
      }
      const adminName = await adminActorName(req as Request & { auth?: AuthPayload });
      const code = issueImpersonationCode({ userId: owner.id, tenantId: id, adminName });
      await this.audit(
        req,
        `Cấp quyền đăng nhập thay chủ salon "${tenant.name}" (Tài khoản: ${owner.loginId})`,
        { tenantId: id, loginId: owner.loginId },
        id,
        "WARN",
      );
      return { code, expiresInSeconds: IMPERSONATION_CODE_TTL_MS / 1000 };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Không đăng nhập thay được: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /* ---------------------- Hồ sơ Super Admin đang đăng nhập ---------------------- */

  private async requireCurrentAdmin(req: Request) {
    const auth = (req as Request & { auth?: AuthPayload }).auth;
    const admin = auth?.kind === "admin"
      ? await prisma.sysAdmin.findUnique({ where: { id: auth.sub } })
      : null;
    if (!admin) {
      throw new HttpException("Phiên đăng nhập không hợp lệ", HttpStatus.UNAUTHORIZED);
    }
    return admin;
  }

  private toAdminProfile(a: { id: string; username: string; name: string; lastLoginAt: Date | null; createdAt: Date }) {
    return {
      id: a.id,
      username: a.username,
      name: a.name,
      lastLoginAt: a.lastLoginAt ? a.lastLoginAt.toISOString() : null,
      createdAt: a.createdAt.toISOString(),
    };
  }

  @Get("me")
  async getMe(@Req() req: Request) {
    return this.toAdminProfile(await this.requireCurrentAdmin(req));
  }

  // Đổi tên hiển thị (dùng trong nhật ký hệ thống)
  @Put("me")
  async updateMe(@Body() body: { name?: string }, @Req() req: Request) {
    const admin = await this.requireCurrentAdmin(req);
    const name = body.name?.trim();
    if (!name || name.length > 100) {
      throw new HttpException("Tên hiển thị là bắt buộc (tối đa 100 ký tự)", HttpStatus.BAD_REQUEST);
    }
    const updated = await prisma.sysAdmin.update({ where: { id: admin.id }, data: { name } });
    await writeAuditLog({
      req,
      actor: updated.name,
      role: "Super Admin",
      action: `Đổi tên hiển thị Super Admin "${admin.name}" → "${updated.name}"`,
      payload: { username: admin.username },
    });
    return this.toAdminProfile(updated);
  }

  // Đổi mật khẩu của chính mình: phải nhập đúng mật khẩu hiện tại
  @Put("me/password")
  async changeMyPassword(
    @Body() body: { currentPassword?: string; newPassword?: string },
    @Req() req: Request,
  ) {
    const admin = await this.requireCurrentAdmin(req);
    const newPassword = body.newPassword || "";
    if (!(await verifyPassword(body.currentPassword || "", admin.passwordHash))) {
      throw new HttpException("Mật khẩu hiện tại không đúng", HttpStatus.BAD_REQUEST);
    }
    if (newPassword.length < 8) {
      throw new HttpException("Mật khẩu mới phải có ít nhất 8 ký tự", HttpStatus.BAD_REQUEST);
    }
    if (newPassword === body.currentPassword) {
      throw new HttpException("Mật khẩu mới phải khác mật khẩu hiện tại", HttpStatus.BAD_REQUEST);
    }
    await prisma.sysAdmin.update({
      where: { id: admin.id },
      data: { passwordHash: await hashPassword(newPassword) },
    });
    await writeAuditLog({
      req,
      actor: admin.name,
      role: "Super Admin",
      action: "Super Admin đổi mật khẩu",
      status: "WARN",
      payload: { username: admin.username },
    });
    return { ok: true };
  }

  // 12. GET INVOICES FOR A TENANT
  @Get("tenants/:id/invoices")
  async getTenantInvoices(@Param("id") id: string) {
    try {
      const invoicesList = await prisma.saasInvoice.findMany({
        where: { tenantId: id, deletedAt: null },
        include: { plan: true },
        orderBy: { createdAt: "desc" },
      });
      return invoicesList.map((inv: any) => ({
        id: inv.invoiceNumber,
        dbId: inv.id,
        planName: inv.plan ? inv.plan.name : "Free",
        amount: Number(inv.amount),
        date: inv.createdAt.toISOString(),
        status: inv.paymentStatus,
        paymentMethod: inv.paymentMethod ?? null,
      }));
    } catch (error) {
      throw new HttpException(
        `Failed to fetch tenant invoices: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
