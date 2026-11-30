-- AlterTable
ALTER TABLE "employee_attendances" ADD COLUMN     "early_leave_minutes" INTEGER NOT NULL DEFAULT 0;

-- Bản ghi "Về sớm" nhập tay trước đây lưu số phút ở late_minutes → chuyển sang cột mới
UPDATE "employee_attendances"
SET "early_leave_minutes" = "late_minutes", "late_minutes" = 0
WHERE "work_status" = 'EARLY_OUT';
