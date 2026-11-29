-- GĐ 4: Chuẩn hóa dữ liệu trạng thái/phương thức thanh toán & thêm ràng buộc CHECK
-- Prisma 5 chưa khai báo được CHECK constraint trong schema.prisma → viết tay ở đây;
-- schema.prisma có comment trỏ về migration này.
--
-- Bảng ánh xạ dữ liệu cũ -> mới (phục vụ kiểm tra / hoàn tác nếu cần):
--   invoices.payment_method:                'TRANSFER' -> 'BANK_TRANSFER'
--   revenue_expenditures.payment_type:      'transfer' -> 'BANK_TRANSFER', 'credit' -> 'CARD', còn lại -> upper(btrim)
--   revenue_expenditures.revenue_expenditure_type: 'income' -> 'INCOME', 'expenditure' -> 'EXPENDITURE'
--   saas_invoices.payment_method:           '%vnpay%' -> 'VNPAY', '%momo%' -> 'MOMO',
--                                           '%chuyển khoản%'/'%transfer%' -> 'BANK_TRANSFER',
--                                           '%tiền mặt%'/'%cash%' -> 'CASH'

-- 1. Chuẩn hóa dữ liệu lệch hiện có
UPDATE "invoices"
  SET "payment_method" = 'BANK_TRANSFER'
  WHERE "payment_method" = 'TRANSFER';

UPDATE "revenue_expenditures"
  SET "payment_type" = CASE lower(btrim("payment_type"))
    WHEN 'transfer' THEN 'BANK_TRANSFER'
    WHEN 'credit' THEN 'CARD'
    ELSE upper(btrim("payment_type"))
  END
  WHERE "payment_type" IS NOT NULL;

UPDATE "revenue_expenditures"
  SET "revenue_expenditure_type" = upper(btrim("revenue_expenditure_type"));

UPDATE "saas_invoices"
  SET "payment_method" = CASE
    WHEN "payment_method" ILIKE '%vnpay%' THEN 'VNPAY'
    WHEN "payment_method" ILIKE '%momo%' THEN 'MOMO'
    WHEN "payment_method" ILIKE '%chuyển khoản%' OR "payment_method" ILIKE '%transfer%' THEN 'BANK_TRANSFER'
    WHEN "payment_method" ILIKE '%tiền mặt%' OR "payment_method" ILIKE '%cash%' THEN 'CASH'
    ELSE upper(btrim("payment_method"))
  END
  WHERE "payment_method" IS NOT NULL;

-- 2. Ràng buộc CHECK ngăn giá trị sai về sau (19 ràng buộc)

-- invoices
ALTER TABLE "invoices"
  ADD CONSTRAINT "invoices_payment_method_check"
  CHECK ("payment_method" IN ('CASH', 'BANK_TRANSFER', 'CARD'));

ALTER TABLE "invoices"
  ADD CONSTRAINT "invoices_status_check"
  CHECK ("status" IN ('COMPLETED', 'CANCELLED'));

ALTER TABLE "invoices"
  ADD CONSTRAINT "invoices_payment_status_check"
  CHECK ("payment_status" IN ('PAID', 'UNPAID', 'REFUNDED'));

-- invoice_items
ALTER TABLE "invoice_items"
  ADD CONSTRAINT "invoice_items_item_type_check"
  CHECK ("item_type" IN ('SERVICE', 'PRODUCT', 'PACKAGE'));

-- bookings
ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_status_check"
  CHECK ("status" IN ('PENDING', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW'));

ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_source_check"
  CHECK ("source" IN ('WALK_IN', 'ONLINE'));

-- booking_details
ALTER TABLE "booking_details"
  ADD CONSTRAINT "booking_details_status_check"
  CHECK ("status" IN ('PENDING', 'CONFIRMED', 'IN_PROGRESS', 'DONE', 'CANCELLED', 'NO_SHOW'));

-- saas_invoices
ALTER TABLE "saas_invoices"
  ADD CONSTRAINT "saas_invoices_payment_method_check"
  CHECK ("payment_method" IS NULL OR "payment_method" IN ('BANK_TRANSFER', 'VNPAY', 'MOMO', 'CASH'));

ALTER TABLE "saas_invoices"
  ADD CONSTRAINT "saas_invoices_payment_status_check"
  CHECK ("payment_status" IN ('PENDING', 'PAID', 'OVERDUE', 'CANCELLED'));

-- tenants
ALTER TABLE "tenants"
  ADD CONSTRAINT "tenants_status_check"
  CHECK ("status" IN ('ACTIVE', 'PENDING', 'SUSPENDED'));

ALTER TABLE "tenants"
  ADD CONSTRAINT "tenants_plan_status_check"
  CHECK ("plan_status" IN ('TRIAL', 'ACTIVE', 'EXPIRED'));

-- users (kèm chuẩn hóa login_id bổ sung từ rà soát GĐ 3)
ALTER TABLE "users"
  ADD CONSTRAINT "users_status_check"
  CHECK ("status" IN ('ACTIVE', 'SUSPENDED', 'INACTIVE'));

ALTER TABLE "users"
  ADD CONSTRAINT "users_login_id_normalized_check"
  CHECK ("login_id" = '' OR "login_id" = lower(btrim("login_id")));

-- salary_advances
ALTER TABLE "salary_advances"
  ADD CONSTRAINT "salary_advances_status_check"
  CHECK ("status" IN ('PENDING', 'APPROVED', 'REJECTED'));

-- employee_monthly_payrolls
ALTER TABLE "employee_monthly_payrolls"
  ADD CONSTRAINT "employee_monthly_payrolls_status_check"
  CHECK ("status" IN ('DRAFT', 'PAID'));

-- employee_attendances
ALTER TABLE "employee_attendances"
  ADD CONSTRAINT "employee_attendances_work_status_check"
  CHECK ("work_status" IN ('PRESENT', 'ABSENT', 'LATE', 'EARLY_OUT', 'LEAVE', 'SICK'));

-- sys_audit_logs
ALTER TABLE "sys_audit_logs"
  ADD CONSTRAINT "sys_audit_logs_status_check"
  CHECK ("status" IN ('SUCCESS', 'FAILED', 'WARN'));

-- revenue_expenditures
ALTER TABLE "revenue_expenditures"
  ADD CONSTRAINT "revenue_expenditures_type_check"
  CHECK ("revenue_expenditure_type" IN ('INCOME', 'EXPENDITURE'));

ALTER TABLE "revenue_expenditures"
  ADD CONSTRAINT "revenue_expenditures_payment_type_check"
  CHECK ("payment_type" IS NULL OR "payment_type" IN ('CASH', 'BANK_TRANSFER', 'CARD'));
