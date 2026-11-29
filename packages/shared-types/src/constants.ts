/**
 * Hằng số trạng thái và phương thức thanh toán dùng chung giữa Backend & Frontend.
 * Mọi giá trị ở đây phải khớp 100% với ràng buộc CHECK trong DB
 * (migration 20261129122030_normalize_status_and_check_constraints).
 */

export const INVOICE_PAYMENT_METHODS = ["CASH", "BANK_TRANSFER", "CARD"] as const;
export type InvoicePaymentMethod = (typeof INVOICE_PAYMENT_METHODS)[number];

export const INVOICE_STATUSES = ["COMPLETED", "CANCELLED"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const INVOICE_PAYMENT_STATUSES = ["PAID", "UNPAID", "REFUNDED"] as const;
export type InvoicePaymentStatus = (typeof INVOICE_PAYMENT_STATUSES)[number];

export const INVOICE_ITEM_TYPES = ["SERVICE", "PRODUCT", "PACKAGE"] as const;
export type InvoiceItemType = (typeof INVOICE_ITEM_TYPES)[number];

export const BOOKING_STATUSES = [
  "PENDING",
  "CONFIRMED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
  "NO_SHOW",
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const BOOKING_DETAIL_STATUSES = [
  "PENDING",
  "CONFIRMED",
  "IN_PROGRESS",
  "DONE",
  "CANCELLED",
  "NO_SHOW",
] as const;
export type BookingDetailStatus = (typeof BOOKING_DETAIL_STATUSES)[number];

export const BOOKING_SOURCES = ["WALK_IN", "ONLINE"] as const;
export type BookingSource = (typeof BOOKING_SOURCES)[number];

export const SAAS_PAYMENT_METHODS = [
  "BANK_TRANSFER",
  "VNPAY",
  "MOMO",
  "CASH",
] as const;
export type SaasPaymentMethod = (typeof SAAS_PAYMENT_METHODS)[number];

export const SAAS_PAYMENT_STATUSES = [
  "PENDING",
  "PAID",
  "OVERDUE",
  "CANCELLED",
] as const;
export type SaasPaymentStatus = (typeof SAAS_PAYMENT_STATUSES)[number];

export const TENANT_STATUSES = ["ACTIVE", "PENDING", "SUSPENDED"] as const;
export type TenantStatus = (typeof TENANT_STATUSES)[number];

export const TENANT_PLAN_STATUSES = ["TRIAL", "ACTIVE", "EXPIRED"] as const;
export type TenantPlanStatus = (typeof TENANT_PLAN_STATUSES)[number];

export const USER_STATUSES = ["ACTIVE", "SUSPENDED", "INACTIVE"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const SALARY_ADVANCE_STATUSES = [
  "PENDING",
  "APPROVED",
  "REJECTED",
] as const;
export type SalaryAdvanceStatus = (typeof SALARY_ADVANCE_STATUSES)[number];

export const PAYROLL_STATUSES = ["DRAFT", "PAID"] as const;
export type PayrollStatus = (typeof PAYROLL_STATUSES)[number];

export const ATTENDANCE_WORK_STATUSES = [
  "PRESENT",
  "ABSENT",
  "LATE",
  "EARLY_OUT",
  "LEAVE",
  "SICK",
] as const;
export type AttendanceWorkStatus = (typeof ATTENDANCE_WORK_STATUSES)[number];

export const AUDIT_LOG_STATUSES = ["SUCCESS", "FAILED", "WARN"] as const;
export type AuditLogStatus = (typeof AUDIT_LOG_STATUSES)[number];

export const REVENUE_EXPENDITURE_TYPES = ["INCOME", "EXPENDITURE"] as const;
export type RevenueExpenditureType = (typeof REVENUE_EXPENDITURE_TYPES)[number];

export const REVENUE_EXPENDITURE_PAYMENT_TYPES = [
  "CASH",
  "BANK_TRANSFER",
  "CARD",
] as const;
export type RevenueExpenditurePaymentType =
  (typeof REVENUE_EXPENDITURE_PAYMENT_TYPES)[number];

export const INVOICE_PAYMENT_METHOD_LABELS: Record<InvoicePaymentMethod, string> = {
  CASH: "Tiền mặt",
  BANK_TRANSFER: "Chuyển khoản",
  CARD: "Quẹt thẻ",
};

export const SAAS_PAYMENT_METHOD_LABELS: Record<SaasPaymentMethod, string> = {
  BANK_TRANSFER: "Chuyển khoản ngân hàng",
  VNPAY: "Cổng thanh toán VNPAY",
  MOMO: "Cổng thanh toán MoMo",
  CASH: "Tiền mặt",
};
