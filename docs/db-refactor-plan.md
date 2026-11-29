# Kế hoạch cải thiện Database (salon_v4)

> Trạng thái: **Hoàn thành** — xong GĐ 0, 1, 2, 3, 4, 5 · Ngày khảo sát: 29/11/2026 · Nguồn số liệu: DB local `salon_v4_local`, schema `packages/database/prisma/schema.prisma`.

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
   - ~~giữ `db:push`~~ → đã **bỏ** hẳn script `db:push` để tránh lỡ tay (xem kết quả bên dưới).
5. Cập nhật `CLAUDE.md` mục 3 và `.agents/rules/database_rule.md` theo quy trình mới.

### Quy trình từ sau GĐ 1
```text
Backup DB local (pg_dump)
  → Sửa schema.prisma
  → npx prisma migrate dev --create-only --name <ten_ngan>   (sinh file, chưa áp)
  → đọc migration.sql (DROP / đổi kiểu → hỏi trước)
  → npx prisma migrate dev                                    (áp lên DB local)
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

### ✅ Kết quả thực hiện (29/11/2026)

- **Backup trước khi đổi:** `db-backups/salon_v4_local_20261129_1849_before_gd2.dump`.
- **Migration** `prisma/migrations/20261129115033_add_query_indexes/` — **46 `CREATE INDEX`**, không có `DROP`/`ALTER`/`UNIQUE`; schema chỉ thêm 46 dòng `@@index` (không chạy `prisma format` để diff gọn). Áp lên DB local bằng `migrate dev`: dữ liệu nguyên vẹn (2.043 hóa đơn), `migrate status` "up to date", chuỗi migration ↔ schema rỗng.
- **Điều chỉnh so với đề xuất** (theo truy vấn thật trong code):
  - `salary_advances`: `(tenant_id, branch_id, advance_date)` + `staff_id` thay cho `(tenant_id, staff_id, advance_date)` — `payroll.controller.ts` luôn lọc `tenantId + branchId`, rồi mới `staffId IN (…)` và khoảng ngày.
  - `customers`: `(tenant_id, branch_id)` ghép thay cho 2 index đơn (ghép đã phủ lọc theo `tenant_id`).
  - **Bổ sung** khóa ngoại 2b bỏ sót nhưng có dùng (lọc hoặc `include`): `staff_id` ở `employee_shifts`, `employee_attendances`, `employee_daily_turns`, `employee_monthly_payrolls`; `user_settings.user_id`; `service_package_details` (`service_package_id`, `service_id`); `employee_salary_configs.staff_id`.
- **Chủ ý chưa đánh index** (khóa ngoại còn lại): `branch_id` đứng riêng ở các bảng đã có index ghép `(tenant_id, branch_id, …)` — truy vấn luôn kèm `tenant_id`, chi nhánh xóa mềm; `plan_id` ở `tenants`/`saas_invoices` (bảng rất nhỏ); `tenant_id`/`branch_id` ở các bảng con luôn truy cập qua khách/gói (`customer_points`, `customer_purchased_packages`, `package_usage_history`, `customer_reviews`); `package_usage_history.service_id`; các bảng chờ GĐ 5.
- **`EXPLAIN ANALYZE` trước → sau** (tenant + chi nhánh lớn nhất):

  | Truy vấn | Trước | Sau |
  |---|---|---|
  | Báo cáo tháng (`invoices` theo chi nhánh + `created_at`) | Seq Scan, bỏ 1.684 dòng | Bitmap Index Scan `invoices_tenant_id_branch_id_created_at_idx` |
  | Lịch hẹn trong ngày (`bookings`) | Seq Scan, bỏ 1.164 dòng | Index Scan `bookings_tenant_id_branch_id_start_time_idx` |
  | Xoay tua trong ngày (`employee_daily_turns`) | Seq Scan, bỏ 579 dòng | Bitmap Index Scan |
  | Ca trực theo tuần (`employee_shifts`) | Seq Scan, bỏ 905 dòng | Bitmap Index Scan |
  | Lịch sử khách (`invoices.customer_id`) | Seq Scan, bỏ 2.042 dòng | Bitmap Index Scan `invoices_customer_id_idx` |
  | `include` dòng hóa đơn (`invoice_items WHERE invoice_id IN (…)`) | Seq Scan | Bitmap Index Scan `invoice_items_invoice_id_idx` |

  Thời gian tuyệt đối đều < 1 ms vì dữ liệu local nhỏ; lợi ích thật nằm ở chỗ chi phí không còn tăng theo tổng số dòng của mọi salon. Khi viết dạng subquery/JOIN trên bảng nhỏ, Postgres vẫn có thể chọn Seq Scan + Hash Join — đó là lựa chọn đúng của planner, không phải thiếu index.
- **Kiểm tra ứng dụng:** typecheck `backend-api`, `tenant-portal`, `internal-admin` đạt; `nest build` + chạy lại backend; gọi thật hóa đơn, lịch hẹn, xoay tua, ca trực, báo cáo tháng, bảng lương, ứng lương, chấm công, khách hàng → 200; không token → 401.
- **Sẵn sàng sang GĐ 3.**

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

### ✅ Kết quả thực hiện (29/11/2026)

- **Kiểm tra dữ liệu trước:** 0 trùng `(tenant_id, login_id)`, 0 `login_id` rỗng, mọi `login_id` đã viết thường; 0 trùng `(tenant_id, phone)` ở khách chưa xóa, 0 SĐT rỗng. Backup: `db-backups/salon_v4_local_20261129_1901_before_gd3.dump`.
- **Chốt `login_id` rỗng:** chọn điều kiện `login_id <> ''` (không bắt buộc ở tầng DB). API tạo/sửa nhân viên đã bắt buộc nhập và nay chặn cả chuỗi toàn khoảng trắng — siết thêm sau nếu cần.
- **Migration** `20261129120145_unique_login_and_customer_phone` (viết tay, 2 partial unique index):
  - `users_tenant_login_active_key` ON `users (tenant_id, login_id) WHERE deleted_at IS NULL AND login_id <> ''`
  - `customers_tenant_phone_active_key` ON `customers (tenant_id, phone) WHERE deleted_at IS NULL AND phone IS NOT NULL AND phone <> ''`
  - Đã thử: Prisma **không** coi 2 index này là lệch — `migrate diff` (migration ↔ schema, DB ↔ schema) rỗng, `migrate dev --create-only` sau đó chỉ sinh migration rỗng. `schema.prisma` có comment ở model `User`/`Customer` trỏ về migration này; **không** thêm `@@unique` trùng.
  - Lỗi vi phạm trả về P2002 với `meta.target = ["tenant_id","login_id"]` / `["tenant_id","phone"]`.
- **Code đi kèm** (helper `apps/backend-api/src/prisma-errors.ts`: `isUniqueViolation(error, column)`, `cleanPhone`):
  - `staff.controller.ts`: tạo/sửa bắt P2002 → `409`; phần sửa nay `trim()` login ID như phần tạo; chặn login ID toàn khoảng trắng → `400`.
  - `customer.controller.ts`: tạo/sửa **trước đây không kiểm tra trùng SĐT** → nay kiểm tra + bắt P2002 → `409` "Số điện thoại này đã thuộc về khách hàng khác trong salon"; SĐT được `trim()`, chuỗi rỗng lưu `null` (trước đây phần sửa có thể lưu `''`).
  - `customer-portal.controller.ts` (đặt lịch online): hai lượt đặt cùng lúc cùng SĐT mới → lượt sau dùng lại khách vừa tạo thay vì lỗi; SĐT được `trim()`.
  - Import nhân viên/khách: mỗi dòng đã có `try/catch` riêng (không hỏng cả lô) → dòng trùng nay báo lý do rõ ràng thay vì "Lỗi hệ thống: …".
  - `auth.controller.ts`: **giữ** vòng thử mật khẩu — vẫn cần khi đăng nhập không kèm salon hoặc nhiều salon trùng tên.
- **Kiểm chứng qua API thật (14/14 đạt):** trùng login ID → 409 (kể cả khác hoa thường/khoảng trắng); 3 yêu cầu tạo cùng lúc → đúng 1 `201`, 2 `409`; sửa sang login ID đã có → 409; xóa mềm rồi tạo lại → 201; khách trùng SĐT khi tạo/sửa → 409; xóa SĐT → `null`; nhiều khách không SĐT → đều 201; 3 yêu cầu tạo khách cùng SĐT cùng lúc → 1 thành công; 2 lượt đặt lịch online cùng lúc → cả 2 thành công, chỉ 1 hồ sơ khách. Khác salon được trùng login ID/SĐT (thử trong transaction rồi ROLLBACK). Dữ liệu thử đã dọn — số dòng về đúng như trước.
- **Chưa làm (ngoài phạm vi):** chuẩn hóa định dạng SĐT (`0971 218 625` và `0971218625` vẫn là hai giá trị khác nhau) — nên làm cùng GĐ 4 nếu cần.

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

### ✅ Kết quả thực hiện (29/11/2026)

- **Backup trước khi đổi:** `D:/WorkSpace/web-project/db-backups/salon_v4_local_20261129_1920_before_gd4.dump` (687.822 bytes).
- **Quyết định nghiệp vụ đã chốt:**
  - `booking_details.status`: giữ `'DONE'` (khớp UI lịch hẹn), `bookings.status` giữ `'COMPLETED'`; khóa riêng 2 cột với đủ các trạng thái đang dùng (`IN_PROGRESS`, `NO_SHOW`…).
  - `saas_invoices.payment_method`: chuẩn hóa chuỗi tự do → `('BANK_TRANSFER', 'VNPAY', 'MOMO', 'CASH')` (nullable); `internal-admin` map sang nhãn tiếng Việt.
  - `users.sex`: giữ nguyên `Nam`/`Nữ` (chỉ hiển thị), không đổi dữ liệu và không gắn `CHECK`.
  - `revenue_expenditures`: chuẩn hóa chữ hoa (`INCOME`/`EXPENDITURE`, `CASH`/`BANK_TRANSFER`/`CARD`) và gắn `CHECK`.
  - Bổ sung từ rà soát GĐ 3: thêm `CHECK ("login_id" = '' OR "login_id" = lower(btrim("login_id")))` trên `users` và `.trim()` SĐT ở `CustomerPortalController.getCustomerProfile`.
- **Migration** `packages/database/prisma/migrations/20261129122030_normalize_status_and_check_constraints/migration.sql`:
  - Chuẩn hóa dữ liệu: `invoices.payment_method` (`TRANSFER` → `BANK_TRANSFER`, 1 dòng), `revenue_expenditures` (31 dòng chữ thường → chữ hoa/`BANK_TRANSFER`), `saas_invoices.payment_method` (4 dòng chuỗi tiếng Việt → mã chuẩn).
  - Thêm **19 ràng buộc `CHECK`** trên 12 bảng (`invoices`, `invoice_items`, `bookings`, `booking_details`, `saas_invoices`, `tenants`, `users`, `salary_advances`, `employee_monthly_payrolls`, `employee_attendances`, `sys_audit_logs`, `revenue_expenditures`).
  - `schema.prisma` thêm comment trỏ về migration GĐ 4; `seed.ts` cập nhật dùng mã chuẩn; `migrate diff` rỗng (không drift).
- **Hằng số dùng chung & Code đi kèm:**
  - `@salon/shared-types` (`packages/shared-types/src/constants.ts`): xuất toàn bộ danh sách mã chuẩn + `INVOICE_PAYMENT_METHOD_LABELS`, `SAAS_PAYMENT_METHOD_LABELS`, đã build `dist/`.
  - Backend (`prisma-errors.ts` thêm `assertInList`, `isCheckViolation`): kiểm tra input trả `400` ở `invoice.controller.ts`, `booking.controller.ts`, `payroll.controller.ts`, `staff.controller.ts`, `staff-import.strategy.ts`, `super-admin.controller.ts`; bỏ gộp tay `TRANSFER` ở `reports.controller.ts`, sửa `paymentMethodTotals` ở `dashboard.controller.ts`, chuẩn hóa `BANK_TRANSFER` ở `tenant-subscription.controller.ts`.
  - Frontend: sửa lỗi hiển thị `"BANK_TRANSFER"` thành `"Quẹt thẻ"` trong `DailyInvoiceModal.tsx`, bỏ `CREDIT` ở `Reports.tsx`, bỏ `TRANSFER` ở mobile `DailyInvoicesModal.tsx`, map nhãn ở `Subscriptions.tsx` và `TenantDrawer.tsx`.
- **Kiểm chứng:**
  - DB local: `GROUP BY` các cột sau migration sạch 100%; thử `UPDATE` giá trị sai trong transaction (`ROLLBACK`) → Postgres chặn bằng lỗi `23514` (`CHECK`); đủ 19 `CHECK` constraint.
  - Dựng thử từ DB trống (`salon_v4_verify_gd4`): `prisma migrate deploy` áp toàn bộ 4 migration sạch, `migrate diff` rỗng, khớp 19 `CHECK` constraint, đã xóa DB tạm.
  - Typecheck 3 app (`backend-api`, `tenant-portal`, `internal-admin`) + `nest build` đạt.
  - API thật trên cổng tạm `3099` (8/8 đạt, đã tắt tiến trình tạm): `reports/summary` & `dashboard-stats` → 200 (chỉ còn `CASH`/`BANK_TRANSFER`), các payload trạng thái/payment sai → `400`, `customer-portal/customers/profile` SĐT có khoảng trắng → `200`, thiếu token → `401`.
- **Sẵn sàng sang GĐ 5.**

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

### ✅ Kết quả thực hiện (29/11/2026)

- **Backup trước khi đổi:** `D:/WorkSpace/web-project/db-backups/salon_v4_local_20261129_1932_before_gd5.dump` (691.798 bytes).
- **Quyết định nghiệp vụ đã chốt:**
  - **Xóa 3 bảng dữ liệu phái sinh:** `daily_revenue_reports`, `daily_branch_revenue`, `daily_employee_revenue` (backend/frontend không đọc ghi, chỉ seed cũ tạo 1 dòng mẫu/bảng).
  - **Giữ lại:** `revenue_expenditures` (31 dòng), `commission_templates` (0 dòng), `commission_template_details` (0 dòng), đồng thời bổ sung **3 index** còn chờ từ GĐ 2 cho 3 bảng này.
- **Migration** `packages/database/prisma/migrations/20261129123300_drop_unused_daily_revenue_tables/migration.sql`:
  - Xóa 7 khóa ngoại và `DROP TABLE` đúng 3 bảng `daily_*`.
  - Tạo 3 index: `commission_templates_tenant_id_idx`, `commission_template_details_template_id_idx`, `revenue_expenditures_tenant_id_branch_id_transaction_date_idx`.
  - Đã chạy `prisma generate`, `db:status` báo "up to date", `migrate diff` rỗng (không drift).
- **Dọn file & đồng bộ tài liệu (5b):**
  - Đã xóa `schema.sql` lỗi thời ở thư mục gốc và xóa dòng tương ứng khỏi `.agents/project_structure.txt`.
  - Đã cập nhật `packages/database/prisma/seed.ts` (bỏ phần `deleteMany`/`create` của 3 bảng `daily_*`).
  - Đã đồng bộ `GEMINI.md` và `.cursorrules` theo quy trình `prisma migrate` mới và trỏ ưu tiên `CLAUDE.md`.
- **Kiểm chứng:**
  - DB local: còn **37 bảng**, 0 bảng `daily_*`, `invoices` 2.043 dòng, `revenue_expenditures` 31 dòng, đủ **19 `CHECK` constraint** và **3 index mới**.
  - Dựng thử từ DB trống (`salon_v4_verify_gd5`): `prisma migrate deploy` áp sạch 5/5 migration, `migrate diff` rỗng, đủ 37 bảng + 19 `CHECK` constraint (đã xóa DB tạm).
  - Typecheck 3 app (`backend-api`, `tenant-portal`, `internal-admin`) + `nest build` đạt.
  - Đã khởi động lại backend mới ở cổng `3000` (PID `7712`) và gọi thử API thật (`login`, `reports/summary`, `dashboard-stats` → `200`; `POST invoices` `TRANSFER` → `400`; thiếu token → `401`).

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
4. Đặt `JWT_SECRET`, `CORS_ORIGINS`, `SUPER_ADMIN_PASSWORD` cho môi trường đó.
