-- GĐ 3: ràng buộc duy nhất trong một salon, chỉ áp cho bản ghi chưa xóa mềm
-- (xóa mềm rồi tạo lại cùng tên đăng nhập / SĐT vẫn được).
-- Prisma 5 chưa khai báo được partial index trong schema.prisma → viết tay ở đây;
-- schema.prisma có comment trỏ về migration này. Không tạo lại các index này bằng @@unique.

-- Tên đăng nhập nhân viên không trùng trong một salon (bỏ qua login_id rỗng)
CREATE UNIQUE INDEX "users_tenant_login_active_key"
  ON "users" ("tenant_id", "login_id")
  WHERE "deleted_at" IS NULL AND "login_id" <> '';

-- SĐT khách hàng không trùng trong một salon (bỏ qua khách chưa có SĐT)
CREATE UNIQUE INDEX "customers_tenant_phone_active_key"
  ON "customers" ("tenant_id", "phone")
  WHERE "deleted_at" IS NULL AND "phone" IS NOT NULL AND "phone" <> '';
