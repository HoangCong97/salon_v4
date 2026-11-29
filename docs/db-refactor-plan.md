# Kế hoạch cải thiện Database (salon_v4)

> Trạng thái: **Đề xuất — chưa thực hiện** · Ngày khảo sát: 29/11/2026 · Nguồn số liệu: DB local `salon_v4_local`, schema `packages/database/prisma/schema.prisma`.

> **Bối cảnh môi trường (cập nhật 29/11/2026):** Supabase cũ của dự án **đã hỏng và không dùng nữa**. Mọi việc trong kế hoạch này làm trên **Postgres local** (`salon_v4_local`) — đây là DB làm việc duy nhất hiện tại. Sau này sẽ tạo **Supabase mới** và dựng schema từ chuỗi migration (xem "Khi kết nối Supabase mới" ở cuối file).

## Tóm tắt

**Không refactor lớn** (đổi tên bảng, viết lại schema, đổi kiểu khóa chính): chưa có test tự động, dữ liệu local là nguồn dữ liệu duy nhất đang có — rủi ro mất dữ liệu cao hơn lợi ích.

Thay vào đó, sửa **có chọn lọc theo 6 giai đoạn**, mỗi giai đoạn là một PR riêng, có cách kiểm chứng và cách hoàn tác:

| GĐ | Nội dung | Rủi ro | Đụng dữ liệu? | Cần duyệt |
|---|---|---|---|---|
| 0 | Chuẩn bị: backup DB local | Thấp | Không | Không |
| 1 | Chuyển từ `db push` sang `prisma migrate` (migration nền) | Thấp | Không | Có |
| 2 | Thêm index cho khóa ngoại & truy vấn theo ngày | Thấp | Không | Có |
| 3 | Thêm ràng buộc duy nhất (nhân viên, khách hàng) | Thấp–TB | Không (đã kiểm tra không trùng) | Có |
| 4 | Chuẩn hóa giá trị trạng thái + ràng buộc CHECK | Trung bình | **Có** (sửa vài dòng lệch) | **Có** |
| 5 | Dọn dẹp bảng/file không dùng | Trung bình | **Có** (xóa bảng) | **Có** — quyết định nghiệp vụ |

Khuyến nghị làm ngay: **GĐ 0 → 1 → 2 → 3**. GĐ 4–5 làm khi đã có migrate và được chốt nghiệp vụ.

Lợi thế của việc làm trước khi có Supabase mới: Supabase mới sẽ được dựng **một lần, đã sạch** (có đủ index, unique, CHECK) bằng `prisma migrate deploy` — không phải sửa dần trên DB production.

---

## Hiện trạng (số liệu khảo sát)

- **40 bảng**, schema 867 dòng. Khóa chính UUID, xóa mềm `deleted_at`, khóa ngoại khai báo đầy đủ — **phần nền tảng ổn**.
- **Chỉ 2 `@@index`** trong toàn schema (`sys_audit_logs`, `sys_notifications`). Postgres **không tự tạo index cho khóa ngoại** → **34 bảng có khóa ngoại không được index** (danh sách ở GĐ 2).
- **Không có thư mục `prisma/migrations`** — thay đổi schema đang áp bằng `prisma db push`, không xem lại/rollback được.
- **Không có enum hay CHECK** cho các cột trạng thái; giá trị là chuỗi tự do và đã lệch (xem GĐ 4).
- Tổng tiền hóa đơn **nhất quán**: 2.043/2.043 hóa đơn thỏa `total_price − discount_amount = final_amount`.
- Không có dữ liệu trùng `(tenant_id, login_id)` ở `users` và `(tenant_id, phone)` ở `customers` → thêm unique an toàn.

Số dòng các bảng lớn nhất (DB local): `invoice_items` 3.155 · `invoices` 2.043 · `booking_details` 1.543 · `bookings` 1.173 · `employee_shifts` 940 · `employee_attendances` 745 · `employee_daily_turns` 582. Với SaaS nhiều salon, các bảng này tăng tuyến tính theo số salon × số ngày.

---

## GĐ 0 — Chuẩn bị

**Mục tiêu:** có bản sao lưu DB local trước khi đổi cấu trúc, và xác nhận DB local khớp schema.

1. **Backup DB local** (lưu ngoài repo, không commit):
   ```bash
   pg_dump "postgresql://postgres:1@localhost:5432/salon_v4_local" -Fc -f salon_v4_local_<ngay>.dump
   ```
   Khôi phục khi cần: `pg_restore --clean -d <url> salon_v4_local_<ngay>.dump`.
2. **Xác nhận DB local khớp schema** (chỉ đọc):
   ```bash
   cd packages/database
   npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --script
   ```
   Kỳ vọng: diff **rỗng**. Có gì khác → `db push` lần cuối cho khớp rồi mới sang GĐ 1.

**Hoàn tác:** không cần.

### ✅ Kết quả thực hiện (29/11/2026)

- **Backup:** `D:/WorkSpace/web-project/db-backups/salon_v4_local_20261129_1830.dump` (654 KB, định dạng custom `-Fc`, pg_dump 18.4 = phiên bản server). Đã **thử khôi phục** vào DB tạm: đủ 40/40 bảng, số dòng các bảng chính khớp 100% (invoices 2.043, invoice_items 3.155, bookings 1.173, customers 152, users 12…), sau đó xóa DB tạm.
- **Lệch schema đã xử lý:** dòng lệch "vô hại" `services.additional_prices` thực chất là **lệch vĩnh viễn**: Postgres tự viết lại default `ARRAY[]::DECIMAL(15,0)[]` thành `(ARRAY[]::numeric[])::numeric(15,0)[]`, nên Prisma luôn thấy khác (đã thử áp lại — không hết). Nếu để nguyên, mỗi lần `prisma migrate dev` ở GĐ 1 sẽ sinh một migration thừa. Đã sửa schema thành `@default(dbgenerated("(ARRAY[]::numeric[])::numeric(15,0)[]"))` — **không đổi DB**, chỉ đổi cách khai báo.
- **Kiểm chứng:** `migrate diff` DB local ↔ schema **rỗng**; backend typecheck đạt; tạo dịch vụ không truyền `additionalPrices` vẫn nhận mặc định `[]` (thử trong transaction rồi hoàn tác).
- **Sẵn sàng sang GĐ 1.**

---

## GĐ 1 — Chuyển sang `prisma migrate`

**Mục tiêu:** mọi thay đổi schema từ nay có file migration trong git, review được trong PR, áp được tuần tự trên mọi môi trường.

### Các bước (trên DB local)

1. **Tạo migration nền (baseline)** mô tả toàn bộ schema hiện có:
   ```bash
   mkdir -p prisma/migrations/0_init
   npx prisma migrate diff \
     --from-empty \
     --to-schema-datamodel prisma/schema.prisma \
     --script > prisma/migrations/0_init/migration.sql
   ```
2. **Đánh dấu đã áp** trên DB local (đã có sẵn bảng) — không chạy lại SQL, không đụng dữ liệu:
   ```bash
   npx prisma migrate resolve --applied 0_init
   ```
3. **Thử dựng từ đầu** trên một DB trống tạm (ví dụ `salon_v4_verify`) để chắc chuỗi migration dựng đúng schema — đây cũng là cách Supabase mới sẽ được dựng:
   ```bash
   DATABASE_URL=postgresql://postgres:1@localhost:5432/salon_v4_verify npx prisma migrate deploy
   ```
   Rồi so sánh với schema (`migrate diff --from-url <verify> --to-schema-datamodel ...` phải rỗng) và xóa DB tạm.
4. Cập nhật script trong `packages/database/package.json`:
   - thêm `"db:migrate": "prisma migrate dev"`, `"db:deploy": "prisma migrate deploy"`;
   - giữ `db:push` nhưng ghi chú *chỉ dùng thử nghiệm nhanh trên DB local*.
5. Cập nhật `CLAUDE.md` mục 3 và `.agents/rules/database_rule.md` theo quy trình mới.

### Quy trình từ sau GĐ 1
```text
Sửa schema.prisma
  → npx prisma migrate dev --name <ten_ngan>   (trên DB local, sinh file migration)
  → review file SQL trong PR
  → merge → npx prisma migrate deploy           (trên DB triển khai — Supabase mới khi có)
```

**Kiểm chứng:** `npx prisma migrate status` báo "Database schema is up to date" trên DB local; DB trống tạm dựng ra khớp schema.
**Hoàn tác:** xóa thư mục `prisma/migrations` và bảng `_prisma_migrations` — dữ liệu nghiệp vụ không bị ảnh hưởng.
**Lưu ý:** `prisma migrate dev` có thể đòi **reset** DB khi phát hiện lệch → reset sẽ **xóa sạch dữ liệu local**. Nếu gặp: dừng lại, backup (GĐ 0), tìm nguyên nhân lệch thay vì đồng ý reset. Trên DB triển khai chỉ dùng `migrate deploy`.

### ✅ Kết quả thực hiện (29/11/2026)

- **Migration nền** `prisma/migrations/0_init/migration.sql` (952 dòng): 40 bảng, 6 index/unique, 84 khóa ngoại; kèm `migration_lock.toml` (`provider = "postgresql"`).
- **Dựng thử từ đầu** trên DB trống `salon_v4_verify` bằng `migrate deploy` → thành công; so sánh với schema: **rỗng**; so sánh với DB local: **rỗng** (cấu trúc giống hệt). Đã xóa DB tạm. → Supabase mới sẽ dựng được bằng đúng lệnh này.
- **DB local** đánh dấu `0_init` đã áp (`migrate resolve --applied`) — không chạy lại SQL, dữ liệu nguyên vẹn (vẫn 2.043 hóa đơn). `migrate status`: "Database schema is up to date!". Thử `migrate dev --create-only` → chỉ sinh migration rỗng (không có lệch) → đã xóa.
- **Script mới** trong `packages/database/package.json`: `db:migrate`, `db:deploy`, `db:status`, `db:seed:system`.
- **Tài liệu**: cập nhật quy trình ở `CLAUDE.md` (mục 3, 8, 9) và `.agents/rules/database_rule.md` (mục 7).
- **Sẵn sàng sang GĐ 2** — từ đây mọi thay đổi schema đi qua `migrate dev` và có file migration trong git.

---

## GĐ 2 — Thêm index

**Mục tiêu:** tránh quét toàn bảng khi lọc theo salon/chi nhánh/ngày — truy vấn gần như mọi màn hình đều có `WHERE tenant_id = … AND branch_id = … AND <ngày> BETWEEN …`.

### 2a. Index ghép cho truy vấn theo thời gian (ưu tiên cao)

| Bảng | Index đề xuất | Phục vụ |
|---|---|---|
| `invoices` | `(tenant_id, branch_id, created_at)` | Dashboard, Báo cáo, danh sách hóa đơn |
| `bookings` | `(tenant_id, branch_id, start_time)` | Lịch hẹn, khung giờ đặt lịch online |
| `employee_shifts` | `(tenant_id, branch_id, work_date)` | Lịch ca trực |
| `employee_attendances` | `(tenant_id, branch_id, work_date)` | Chấm công |
| `employee_daily_turns` | `(tenant_id, branch_id, work_date)` | Xoay tua thợ |
| `salary_advances` | `(tenant_id, staff_id, advance_date)` | Ứng lương |
| `employee_monthly_payrolls` | `(tenant_id, salary_period)` | Bảng lương |
| `saas_invoices` | `(tenant_id, created_at)` | Hóa đơn gói SaaS |

### 2b. Index cho khóa ngoại dùng để JOIN / lọc

| Bảng | Cột |
|---|---|
| `invoice_items` | `invoice_id`, `staff_id` |
| `invoices` | `customer_id`, `booking_id`, `staff_id` |
| `booking_details` | `booking_id`, `staff_id`, `service_id` |
| `bookings` | `customer_id` |
| `customers` | `tenant_id`, `branch_id` |
| `customer_points` | `customer_id` |
| `customer_purchased_packages` | `customer_id`, `service_package_id` |
| `customer_reviews` | `booking_id`, `customer_id` |
| `package_usage_history` | `customer_id`, `package_id` |
| `services` | `(tenant_id, branch_id)`, `category_id` |
| `inventories` | `(tenant_id, branch_id)` |
| `users` | `tenant_id`, `role_id` |
| `user_branches` | `user_id`, `branch_id` |
| `branches`, `roles`, `service_categories`, `service_packages` | `tenant_id` |
| `role_permissions` | `permission_id` (đã có unique `(role_id, permission_id)` phủ `role_id`) |

Các bảng còn lại trong danh sách "khóa ngoại thiếu index" (`commission_*`, `daily_*_revenue`, `revenue_expenditures`) **chờ quyết định ở GĐ 5** — không đánh index cho bảng có thể bị bỏ.

### Cách viết trong Prisma (ví dụ)
```prisma
model Invoice {
  // ...
  @@index([tenantId, branchId, createdAt])
  @@index([customerId])
  @@index([bookingId])
  @@map("invoices")
}
```

### Lưu ý
- Với dữ liệu local (vài nghìn dòng) tạo index mất < 1 giây; Supabase mới được dựng trống nên cũng không có vấn đề khóa bảng.
- Chỉ khi sau này thêm index vào một DB production **đã có nhiều dữ liệu** mới cần `CREATE INDEX CONCURRENTLY` (viết tay trong `migration.sql`, chạy ngoài transaction).

**Kiểm chứng:** `EXPLAIN ANALYZE` truy vấn Dashboard/Báo cáo trước và sau — kỳ vọng chuyển từ `Seq Scan` sang `Index Scan`/`Bitmap Index Scan`.
**Hoàn tác:** migration `DROP INDEX` tương ứng; không mất dữ liệu.

---

## GĐ 3 — Ràng buộc duy nhất

| Bảng | Ràng buộc | Lý do | Dữ liệu trùng hiện tại |
|---|---|---|---|
| `users` | `@@unique([tenantId, loginId])` | Một salon không được có 2 nhân viên cùng tên đăng nhập. Hiện code đăng nhập phải thử mật khẩu lần lượt với từng tài khoản trùng `loginId` | 0 |
| `customers` | `@@unique([tenantId, phone])` | Tránh tạo trùng hồ sơ khách theo SĐT; trang đặt lịch tra khách theo SĐT | 0 |

### Vấn đề cần chốt
- **Xóa mềm**: unique thường sẽ chặn tạo lại nhân viên/khách cùng SĐT sau khi đã xóa mềm. Đề xuất dùng **partial unique index** chỉ áp cho bản ghi chưa xóa:
  ```sql
  CREATE UNIQUE INDEX users_tenant_login_active_key
    ON users (tenant_id, login_id) WHERE deleted_at IS NULL;
  CREATE UNIQUE INDEX customers_tenant_phone_active_key
    ON customers (tenant_id, phone) WHERE deleted_at IS NULL AND phone IS NOT NULL;
  ```
  Prisma 5 chưa khai báo được partial index trong schema → viết SQL tay trong migration (Prisma vẫn quản lý được file migration đó).
- `users.login_id` đang `@default("")` → nhân viên chưa có login ID sẽ trùng nhau bằng chuỗi rỗng. Cần thêm `AND login_id <> ''` vào điều kiện, hoặc bắt buộc nhập login ID.

### Thay đổi code đi kèm
- `staff.controller.ts` (tạo/sửa nhân viên) và `customer.controller.ts`: bắt lỗi Prisma `P2002` → trả `409 Conflict` với thông báo tiếng Việt ("Tên đăng nhập đã tồn tại trong salon").
- Import nhân viên/khách hàng (`import-engine/strategies/*`): bỏ qua hoặc cập nhật bản ghi trùng thay vì lỗi cả lô.
- `auth.controller.ts`: có thể đơn giản hóa vòng thử mật khẩu khi đã đảm bảo duy nhất trong một salon (giữ nguyên khi đăng nhập không kèm salon).

**Kiểm chứng:** tạo nhân viên trùng login ID trong cùng salon → 409; khác salon → thành công; xóa mềm rồi tạo lại → thành công.
**Hoàn tác:** `DROP INDEX`.

---

## GĐ 4 — Chuẩn hóa giá trị trạng thái

### Giá trị đang có trong DB

| Cột | Giá trị hiện có | Vấn đề |
|---|---|---|
| `invoices.payment_method` | `CASH` 1247 · `BANK_TRANSFER` 795 · **`TRANSFER` 1** | Hai mã cho cùng một ý nghĩa; trang Báo cáo đang phải gộp tay |
| `revenue_expenditures.payment_type` | `transfer` 19 · `cash` 12 | Chữ thường, khác quy ước của `invoices` |
| `revenue_expenditures.revenue_expenditure_type` | `expenditure` · `income` | Chữ thường |
| `saas_invoices.payment_method` | "Chuyển khoản", "Cổng thanh toán VNPAY", "Chuyển khoản (Vietcombank)", "Cổng thanh toán Momo" | Văn bản tự do, không thống kê được |
| `users.sex` | `Nam` · `Nữ` | Lưu nhãn hiển thị thay vì mã |
| `bookings.status` | `COMPLETED` · `CANCELLED` · `PENDING` · `CONFIRMED` | Ổn |
| `booking_details.status` | `DONE` · `CANCELLED` · `CONFIRMED` · `PENDING` | Dùng `DONE`, trong khi `bookings` dùng `COMPLETED` — cân nhắc thống nhất |
| `invoices.status`, `invoices.payment_status` | chỉ `COMPLETED`, `PAID` | Ổn |
| `tenants.status`, `tenants.plan_status`, `salary_advances.status`, `employee_monthly_payrolls.status`, `employee_attendances.work_status`, `invoice_items.item_type` | các mã viết hoa nhất quán | Ổn |

### Đề xuất
1. **Sửa dữ liệu lệch** (migration dữ liệu):
   ```sql
   UPDATE invoices SET payment_method = 'BANK_TRANSFER' WHERE payment_method = 'TRANSFER';
   -- Thống nhất cùng bộ mã với invoices: cash → CASH, transfer → BANK_TRANSFER
   UPDATE revenue_expenditures
     SET payment_type = CASE payment_type WHEN 'transfer' THEN 'BANK_TRANSFER' ELSE upper(payment_type) END;
   UPDATE revenue_expenditures SET revenue_expenditure_type = upper(revenue_expenditure_type);
   ```
   `saas_invoices.payment_method`: tách thành mã (`BANK_TRANSFER`, `VNPAY`, `MOMO`) + giữ chi tiết ngân hàng ở cột/ghi chú riêng — cần chốt danh sách mã.
2. **Chặn giá trị sai về sau** bằng `CHECK` (thêm/bớt giá trị dễ hơn enum Postgres):
   ```sql
   ALTER TABLE invoices ADD CONSTRAINT invoices_payment_method_check
     CHECK (payment_method IN ('CASH', 'BANK_TRANSFER', 'CARD'));
   ```
   Áp tương tự cho các cột trạng thái ở bảng trên.
3. **Đưa danh sách mã vào `@salon/shared-types`** (hằng số + type) để backend và frontend dùng chung, xóa các chỗ so sánh chuỗi viết tay (ví dụ gộp `TRANSFER` trong `reports.controller.ts`).
4. `users.sex`: giữ nguyên nếu chỉ dùng hiển thị; nếu cần lọc/thống kê thì đổi sang mã `MALE`/`FEMALE`/`OTHER` và map nhãn ở UI.

**Kiểm chứng:** truy vấn `GROUP BY` từng cột sau migration chỉ còn giá trị hợp lệ; thử ghi giá trị sai qua API → lỗi 400/CHECK.
**Hoàn tác:** `DROP CONSTRAINT`; với `UPDATE` dữ liệu — giữ bảng ánh xạ cũ → mới trong migration để đảo ngược nếu cần.

---

## GĐ 5 — Dọn dẹp

### 5a. Bảng backend không đọc/ghi (chỉ seed dùng)

| Bảng | Số dòng (local) | Nghiệp vụ dự kiến | Đề xuất |
|---|---|---|---|
| `daily_revenue_reports` | 1 | Báo cáo doanh thu ngày tổng hợp sẵn | Bỏ — báo cáo hiện tính trực tiếp từ `invoices` (dữ liệu phái sinh, trái quy tắc DB của dự án) |
| `daily_branch_revenue` | 1 | Doanh thu ngày theo chi nhánh | Bỏ — như trên |
| `daily_employee_revenue` | 1 | Doanh thu ngày theo nhân viên | Bỏ — như trên |
| `revenue_expenditures` | 31 | Sổ thu/chi ngoài hóa đơn | **Giữ nếu** sắp làm tính năng Thu/Chi; nếu không thì bỏ |
| `commission_templates`, `commission_template_details` | 0 | Mẫu hoa hồng; `employee_salary_configs.commission_template_id` trỏ tới | **Giữ nếu** sắp làm cấu hình hoa hồng theo mẫu; nếu bỏ phải xóa cả cột khóa ngoại ở `employee_salary_configs` |

**Cần người dùng chốt** từng bảng: giữ (kèm kế hoạch tính năng) hay bỏ. Dữ liệu hiện có trong các bảng này đều do seed tạo; vẫn nên backup (GĐ 0) rồi mới tạo migration `DROP TABLE`. Đồng thời xóa phần seed tương ứng trong `prisma/seed.ts`.

### 5b. File lỗi thời
- `schema.sql` ở thư mục gốc (34 KB, tên bảng tiền tố `sal_`) không khớp schema thật → **xóa**; nguồn sự thật duy nhất là `schema.prisma` + `prisma/migrations`.
- Cập nhật `.agents/rules/database_rule.md`, `GEMINI.md`, `.cursorrules` theo quy trình migrate mới.

**Hoàn tác:** khôi phục từ backup GĐ 0 / CSV đã xuất; `schema.sql` khôi phục từ git.

---

## Ngoài phạm vi (không làm trong kế hoạch này)

- Đổi tên bảng/cột, đổi kiểu khóa chính, tách schema theo tenant (schema-per-tenant) hoặc dùng Row Level Security của Supabase.
- Dựng tầng repository/service cho backend — là việc của backend, có thể làm độc lập.
- Sửa logic tính giảm giá khác nhau giữa Dashboard và Báo cáo (Dashboard tổng 64.016.000 đ, Báo cáo 63.566.000 đ cho cùng tháng 11/2026) — là logic ứng dụng, dữ liệu hóa đơn vẫn nhất quán.

## Thứ tự PR đề xuất

1. `chore(db): baseline prisma migrations` — GĐ 0 + 1
2. `perf(db): add indexes for tenant/branch/date queries` — GĐ 2
3. `feat(db): unique login per tenant and customer phone` — GĐ 3 (+ code bắt lỗi 409)
4. `refactor(db): normalize status values with check constraints` — GĐ 4 (sau khi chốt danh sách mã)
5. `chore(db): drop unused tables and legacy schema.sql` — GĐ 5 (sau khi chốt bảng nào bỏ)

Mỗi PR: chạy trên DB local → typecheck 3 app → gọi thử API liên quan → review file migration SQL.

## Khi kết nối Supabase mới

1. Tạo project Supabase mới; lấy chuỗi kết nối pooler (`DATABASE_URL`, cổng 6543, `?pgbouncer=true`) và direct (`DIRECT_DATABASE_URL`, cổng 5432) → cập nhật `.env` (không commit).
2. Dựng schema từ chuỗi migration: `npx prisma migrate deploy` (không dùng `db push`, không dùng `migrate dev`).
3. Chọn **một** trong hai cách nạp dữ liệu (không làm cả hai — sẽ trùng khóa):
   - **DB trống:** `SUPER_ADMIN_PASSWORD=<mật khẩu mạnh> npx tsx prisma/seed-system-data.ts --no-sample` → tạo 3 gói SaaS, 20 quyền chuẩn, Super Admin; không chèn cấu hình tích hợp giả, nhật ký/thông báo mẫu. Sau đó nhập SMS/Email/VNPAY/tài khoản ngân hàng thật ở Super Admin › Cài đặt. Đã thử trên DB trống dựng bằng `migrate deploy`: chạy lại nhiều lần không trùng, không ghi đè giá gói đã sửa. **Không** chạy `prisma/seed.ts` (xóa rồi tạo lại) trên môi trường thật.
   - **Chuyển dữ liệu từ local:** sau `migrate deploy`, `pg_dump --data-only --exclude-table=_prisma_migrations` từ local → `pg_restore` vào Supabase (không dùng `--disable-triggers`: Supabase không cấp quyền superuser) (`_prisma_migrations` đã có sẵn dòng `0_init` do `deploy` ghi, chép thêm sẽ trùng khóa), rồi so số dòng các bảng chính.
5. Đặt `JWT_SECRET`, `CORS_ORIGINS`, `SUPER_ADMIN_PASSWORD` cho môi trường đó.
