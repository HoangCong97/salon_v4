-- DropForeignKey
ALTER TABLE "daily_branch_revenue" DROP CONSTRAINT "daily_branch_revenue_branch_id_fkey";

-- DropForeignKey
ALTER TABLE "daily_branch_revenue" DROP CONSTRAINT "daily_branch_revenue_tenant_id_fkey";

-- DropForeignKey
ALTER TABLE "daily_employee_revenue" DROP CONSTRAINT "daily_employee_revenue_branch_id_fkey";

-- DropForeignKey
ALTER TABLE "daily_employee_revenue" DROP CONSTRAINT "daily_employee_revenue_staff_id_fkey";

-- DropForeignKey
ALTER TABLE "daily_employee_revenue" DROP CONSTRAINT "daily_employee_revenue_tenant_id_fkey";

-- DropForeignKey
ALTER TABLE "daily_revenue_reports" DROP CONSTRAINT "daily_revenue_reports_branch_id_fkey";

-- DropForeignKey
ALTER TABLE "daily_revenue_reports" DROP CONSTRAINT "daily_revenue_reports_tenant_id_fkey";

-- DropTable
DROP TABLE "daily_branch_revenue";

-- DropTable
DROP TABLE "daily_employee_revenue";

-- DropTable
DROP TABLE "daily_revenue_reports";

-- CreateIndex
CREATE INDEX "commission_template_details_template_id_idx" ON "commission_template_details"("template_id");

-- CreateIndex
CREATE INDEX "commission_templates_tenant_id_idx" ON "commission_templates"("tenant_id");

-- CreateIndex
CREATE INDEX "revenue_expenditures_tenant_id_branch_id_transaction_date_idx" ON "revenue_expenditures"("tenant_id", "branch_id", "transaction_date");
