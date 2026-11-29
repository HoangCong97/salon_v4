import { HttpException, HttpStatus } from "@nestjs/common";
import { prisma, Prisma } from "@salon/database";
import { isUniqueViolation } from "./prisma-errors";

/**
 * Quy tắc gói SaaS dùng chung cho: tạo salon, đổi gói thủ công, duyệt hóa đơn.
 * - Không gắn gói (FREE) = dùng thử FREE_TRIAL_DAYS ngày, planStatus TRIAL.
 * - Gói trả phí = PAID_PLAN_MONTHS tháng, planStatus ACTIVE. Gia hạn cùng gói khi còn hạn thì
 *   cộng dồn từ ngày hết hạn hiện tại (không làm mất số ngày còn lại).
 * - planExpiresAt = null (salon tạo từ trước khi có quy tắc này) được coi là không hết hạn.
 */
export const FREE_TRIAL_DAYS = 14;
export const PAID_PLAN_MONTHS = 1;

export interface PlanPeriod {
  planId: string | null;
  planStatus: "TRIAL" | "ACTIVE";
  planStartedAt: Date;
  planExpiresAt: Date;
}

export function computePlanPeriod(
  plan: { id: string } | null,
  current?: { planId: string | null; planStartedAt: Date | null; planExpiresAt: Date | null },
  now: Date = new Date(),
): PlanPeriod {
  if (!plan) {
    const expires = new Date(now);
    expires.setDate(expires.getDate() + FREE_TRIAL_DAYS);
    return { planId: null, planStatus: "TRIAL", planStartedAt: now, planExpiresAt: expires };
  }

  const renewing =
    !!current &&
    current.planId === plan.id &&
    !!current.planExpiresAt &&
    current.planExpiresAt > now;
  const from = renewing ? new Date(current!.planExpiresAt!) : new Date(now);
  const expires = new Date(from);
  expires.setMonth(expires.getMonth() + PAID_PLAN_MONTHS);
  return {
    planId: plan.id,
    planStatus: "ACTIVE",
    planStartedAt: renewing && current!.planStartedAt ? current!.planStartedAt : now,
    planExpiresAt: expires,
  };
}

/** Gói đã hết hạn (null = salon cũ chưa có hạn → không coi là hết hạn) */
export function isPlanExpired(planExpiresAt: Date | null | undefined, now: Date = new Date()) {
  return !!planExpiresAt && planExpiresAt.getTime() <= now.getTime();
}

/* ----------------------------- Giờ Việt Nam ----------------------------- */

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/** Ngày đầu tháng (giờ VN) lệch `monthOffset` tháng so với tháng hiện tại, trả về mốc UTC */
export function vnMonthStart(monthOffset = 0, now: Date = new Date()): Date {
  const vn = new Date(now.getTime() + VN_OFFSET_MS);
  return new Date(
    Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth() + monthOffset, 1) - VN_OFFSET_MS,
  );
}

/** "2026-11" theo giờ VN */
export function vnMonthKey(date: Date): string {
  const vn = new Date(date.getTime() + VN_OFFSET_MS);
  return `${vn.getUTCFullYear()}-${String(vn.getUTCMonth() + 1).padStart(2, "0")}`;
}

/* ---------------------------- Số hóa đơn SaaS ---------------------------- */

/**
 * Tạo hóa đơn SaaS với số INV-SAAS-<năm>-<số thứ tự>. Lấy số lớn nhất trong năm + 1
 * (không dùng count vì có thể trùng khi có bản ghi bị xóa) và thử lại nếu bị trùng do tạo đồng thời.
 */
export async function createSaasInvoiceWithNumber<T extends Prisma.SaasInvoiceInclude>(
  data: Omit<Prisma.SaasInvoiceUncheckedCreateInput, "invoiceNumber">,
  include: T,
) {
  const year = new Date(Date.now() + VN_OFFSET_MS).getUTCFullYear();
  const prefix = `INV-SAAS-${year}-`;
  for (let attempt = 0; attempt < 5; attempt++) {
    const rows = await prisma.saasInvoice.findMany({
      where: { invoiceNumber: { startsWith: prefix } },
      select: { invoiceNumber: true },
    });
    const max = rows.reduce((m, r) => {
      const n = parseInt(r.invoiceNumber.slice(prefix.length), 10);
      return Number.isFinite(n) && n > m ? n : m;
    }, 0);
    const invoiceNumber = `${prefix}${String(max + 1 + attempt).padStart(4, "0")}`;
    try {
      return await prisma.saasInvoice.create({ data: { ...data, invoiceNumber }, include });
    } catch (error) {
      if (!isUniqueViolation(error, "invoice_number") && !isUniqueViolation(error)) throw error;
    }
  }
  throw new Error("Không sinh được số hóa đơn, vui lòng thử lại");
}

/* ------------------------------ Hạn mức gói ------------------------------ */

/** Hạn mức khi salon chưa gắn gói (dùng thử) — khớp với API subscription */
export const FREE_LIMITS = { maxBranches: 1, maxStaff: 5 };

/**
 * Chặn tạo mới khi vượt hạn mức chi nhánh / nhân viên của gói (-1 = không giới hạn).
 * Ném 403 kèm thông báo nâng cấp gói.
 */
export async function assertPlanQuota(
  tenantId: string,
  kind: "branches" | "staff",
  adding = 1,
) {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { plan: { select: { name: true, maxBranches: true, maxStaff: true } } },
  });
  const planName = tenant?.plan?.name ?? "Dùng thử (Free)";
  const max =
    kind === "branches"
      ? (tenant?.plan?.maxBranches ?? FREE_LIMITS.maxBranches)
      : (tenant?.plan?.maxStaff ?? FREE_LIMITS.maxStaff);
  if (max === -1) return;

  const current =
    kind === "branches"
      ? await prisma.branch.count({ where: { tenantId, deletedAt: null } })
      : await prisma.user.count({ where: { tenantId, deletedAt: null } });
  if (current + adding > max) {
    const label = kind === "branches" ? "chi nhánh" : "nhân viên";
    throw new HttpException(
      `${planName} cho phép tối đa ${max} ${label} (hiện có ${current}). Vui lòng nâng cấp gói để thêm ${label}.`,
      HttpStatus.FORBIDDEN,
    );
  }
}
