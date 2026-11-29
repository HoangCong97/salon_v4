# Kế hoạch hoàn thiện trang Super Admin (internal-admin)

> Trạng thái: **Hoàn thành** Đợt 1, 2, 3 (29/11/2026; mục 14 không làm theo quyết định của người dùng) · Ngày rà soát: 29/11/2026 · Phạm vi: `apps/internal-admin` + API `/api/super-admin/*` (`super-admin.controller.ts`, `system.controller.ts`) và các phần liên quan trong `tenant-subscription.controller.ts`.

> **Bối cảnh môi trường:** hệ thống đã chạy trên cloud (Supabase mới + Render + Vercel); đẩy `main` là triển khai. Việc gì đổi schema thì tạo migration ở **DB local** trước; chỉ áp lên Supabase bằng `prisma migrate deploy` khi đã được duyệt. Không chạy lệnh trực tiếp vào DB cloud.

## Đã xong trước đợt rà soát này

- Tạo salon kèm tài khoản chủ salon (mật khẩu do admin nhập), dùng thử 14 ngày.
- Salon bị tạm ngưng → chỉ xem (guard chặn ghi, có cache 30 giây); vẫn được gửi yêu cầu mua / gia hạn gói.
- Duyệt hóa đơn gói → tự kích hoạt lại salon đang tạm ngưng.
- Thẻ "Tài khoản chủ salon": tạo tài khoản cho salon cũ / đặt lại mật khẩu.

## Kết quả triển khai (29/11/2026)

- Kiểm chứng trên DB local: API Đợt 1 đạt 36/36, Đợt 2–3 đạt 38/38, giao diện (Chrome headless) đạt 20/20, không có lỗi JS.
- Phát hiện và sửa thêm ngoài kế hoạch:
  - **Lỗ hổng:** `/api/import/execute?tenantId=` cho nhân viên salon này ghi vào salon khác. Guard giờ kiểm tra `tenantId` cả trên đường dẫn lẫn query.
  - Nút "Cấu hình 2FA" giả đã bỏ; chỉ báo "Live" theo kết nối WebSocket thật.
  - Tên admin trong nhật ký đọc từ DB, nên đổi tên có hiệu lực ngay.
- Lưu ý khi triển khai: salon có `plan_expires_at` đã qua sẽ **chuyển sang chỉ xem ngay**. Salon cũ có `plan_expires_at = null` không bị ảnh hưởng. Super Admin có thể đổi gói để mở lại.
- Mã đăng nhập thay lưu trong bộ nhớ backend: chạy nhiều instance trên Render thì cần chuyển sang lưu dùng chung.

## Tóm tắt

| Đợt | Nội dung | Mục | Đổi schema? | Cần chốt nghiệp vụ |
|---|---|---|---|---|
| 1 | Sửa số liệu sai & lỗ hổng nghiệp vụ | 1, 3, 4, 5, 6, 7, 8, 9, 17 | Không | Không |
| 2 | Bổ sung chức năng còn thiếu | 10, 12, 13, 15, 16 | Có thể (mục 10) | Không |
| 3 | Thực thi gói, đăng nhập thay | 2, 11 | Không | Đã chốt (29/11/2026) |

**Quyết định của người dùng (29/11/2026):**
- Mục 2: salon hết hạn gói thì **chỉ xem** (như tạm ngưng, vẫn được mua / gia hạn gói). Vượt hạn mức chi nhánh / nhân viên: **chặn tạo mới**, báo cần nâng cấp (khuyến nghị, người dùng chưa phản đối).
- Mục 11: làm **đăng nhập thay thật**: mã dùng một lần 60 giây → token 30 phút dưới tên chủ salon, ghi nhật ký WARN, tenant-portal có băng "Đang đăng nhập thay" + nút Thoát.
- Mục 14: **không làm**.

Mỗi đợt: typecheck 3 app → `nest build` → gọi API thật trên DB local (kể cả 400/401/403/404) → chụp màn hình → commit theo chủ đề.

---

## 🔴 Sai nghiệp vụ / số liệu sai

### 1. Phân bổ gói ở Tổng quan đếm sai (Đợt 1)
- **Hiện trạng:** `super-admin.controller.ts:75`, `plansDistribution = { premium, basic, free }`, nên mọi gói khác (gồm **Plus**) bị tính là Free. Đã thấy thực tế: biểu đồ hiện "Free Trial 3 salon" trong khi có 2 salon Plus.
- **Sửa:** đếm theo mã gói động (mọi gói trong `saas_plans` + "FREE"); frontend Dashboard vẽ theo danh sách trả về, không viết cứng 3 nhóm.
- **Kiểm chứng:** số salon theo từng gói khớp với `SELECT plan_id, count(*) FROM tenants WHERE deleted_at IS NULL GROUP BY 1`.

### 2. Gói chỉ là nhãn, chưa có hiệu lực (Đợt 3: đã chốt "hết hạn = chỉ xem", vượt hạn mức = chặn tạo mới)
- **Hiện trạng:**
  - Không có job chuyển `planStatus` sang `EXPIRED`; chỉ API subscription tự tính "EXPIRED" để hiển thị (`tenant-subscription.controller.ts:76`). Backend không chặn gì khi hết hạn.
  - `maxBranches` / `maxStaff` không được kiểm tra ở bất kỳ API tạo chi nhánh / nhân viên nào.
- **Cần chốt:**
  - Hết hạn thì: (a) chỉ xem như tạm ngưng, (b) cho N ngày ân hạn rồi chỉ xem, hay (c) chặn hẳn?
  - Vượt hạn mức chi nhánh / nhân viên: chặn tạo mới (403 kèm thông báo nâng cấp) hay chỉ cảnh báo?
- **Hướng sửa:**
  - Mở rộng `security/tenant-status.ts` để trả cả trạng thái gói (hết hạn tính theo `planExpiresAt`, không cần cron).
  - Guard áp quy tắc đã chốt; vẫn cho `buy-plan` (đã có `@AllowWhenTenantSuspended`).
  - Kiểm tra hạn mức trong `branch.controller` / `staff.controller` / import nhân viên.
  - Tenant-portal hiện băng cảnh báo hết hạn.

### 3. MRR sai (Đợt 1)
- **Hiện trạng:**
  - MRR cộng giá gói của mọi salon `ACTIVE`, kể cả gói đã hết hạn.
  - Mốc tháng dùng giờ server (`super-admin.controller.ts:101`), mà Render chạy UTC, nên 7 giờ đầu mỗi tháng (giờ VN) bị tính vào tháng trước.
- **Sửa:**
  - Chỉ cộng salon còn hạn gói.
  - Tính mốc tháng theo `+07:00` như `reports.controller.ts`; lịch sử 6 tháng cũng chia theo giờ VN.

### 4. Duyệt hóa đơn (Đợt 1)
- **Hiện trạng** (`approveInvoice`, `super-admin.controller.ts:768`):
  - Duyệt lại được hóa đơn đã `PAID`; mỗi lần duyệt lại thì gia hạn thêm.
  - Hạn mới = hôm nay + 1 tháng, nên gia hạn sớm thì mất số ngày còn lại.
  - Không có thao tác Từ chối / Hủy, nên hóa đơn `PENDING` rác tồn mãi.
- **Sửa:**
  - Chỉ duyệt khi `PENDING` (khác thì trả 409).
  - Cùng gói còn hạn: cộng dồn từ `planExpiresAt`. Đổi gói: tính từ hôm nay.
  - Thêm `PUT /super-admin/invoices/:id/cancel` → `CANCELLED` (đã có trong CHECK, không đổi schema), kèm ghi nhật ký, thông báo cho salon và nút "Từ chối" ở trang Gói dịch vụ.

### 5. Số hóa đơn có thể trùng (Đợt 1)
- **Hiện trạng:** `tenant-subscription.controller.ts:173` sinh số bằng `count + 1`. Nếu có bản ghi bị xóa hẳn, hoặc hai salon mua cùng lúc, thì trùng số → vi phạm unique → lỗi 500. Đã gặp khi thử (`INV-SAAS-2026-0005` lặp lại).
- **Sửa:** lấy số lớn nhất trong năm rồi +1, thử lại khi gặp `isUniqueViolation`; không cần đổi schema.

### 6. Đổi gói thủ công không đặt trạng thái/hạn (Đợt 1)
- **Hiện trạng:** `changeTenantPlan` (`:660`) chỉ đổi `planId`. Salon `EXPIRED` được đổi gói vẫn `EXPIRED`, còn hạn cũ thì giữ nguyên.
- **Sửa:**
  - Đặt `planStatus` (`ACTIVE`, hoặc `TRIAL` khi về FREE), `planStartedAt` và `planExpiresAt` theo cùng quy tắc với lúc tạo salon và lúc duyệt hóa đơn.
  - Gộp 3 chỗ này vào một hàm dùng chung để không lệch nhau.

### 7. Sửa thông tin salon không kiểm tra (Đợt 1)
- **Hiện trạng:** `updateTenant` (`:885`) nhận mọi giá trị. Tên rỗng vẫn lưu được; SĐT không chuẩn hóa, không kiểm tra trùng, trong khi SĐT chính là ô "Cửa hàng" khi đăng nhập.
- **Sửa:**
  - Bắt buộc tên, chủ sở hữu, SĐT.
  - Chuẩn hóa SĐT bằng `normalizePhone`, trùng thì 409, salon không tồn tại thì 404.
  - Khi SĐT đổi: hiện cảnh báo trên UI "chủ salon sẽ đăng nhập bằng SĐT mới ở ô Cửa hàng". ID đăng nhập của chủ salon giữ nguyên, có ghi chú rõ.

### 8. Nhật ký không ghi đúng người thực hiện (Đợt 1)
- **Hiện trạng:** `super-admin.controller.ts:38` và `system.controller.ts:212` luôn ghi `actor: "Super Admin"`.
- **Sửa:** lấy tên admin từ `req.auth` (payload JWT `kind: "admin"`).

### 9. Gói dịch vụ: thiếu tạo/xóa, không kiểm tra dữ liệu (Đợt 1)
- **Hiện trạng:** chỉ có `GET /plans` và `PUT /plans/:id`. Giá âm hoặc không phải số vẫn lưu được. Mọi lỗi đều thành 500.
- **Sửa:**
  - Thêm `POST /super-admin/plans`: mã gói duy nhất, viết hoa, không được là `FREE`.
  - Thêm `DELETE /super-admin/plans/:id`: xóa mềm; nếu còn salon đang dùng gói thì chặn (409).
  - Kiểm tra giá ≥ 0, hạn mức là số nguyên dương hoặc -1 (không giới hạn).
  - Thêm nút Thêm gói / Xóa gói ở trang Gói dịch vụ.

---

## 🟠 Thiếu chức năng

### 10. Quản lý tài khoản Super Admin (Đợt 2)
- **Hiện trạng:**
  - Không đổi được mật khẩu của chính mình; không thêm / khóa được admin khác.
  - Nút "Hồ sơ cá nhân" (`Topbar.tsx:412`) không có `onClick`.
  - Email `hoang@admin.com` (`Topbar.tsx:394`) là chữ viết cứng.
- **Sửa:**
  - `PUT /super-admin/me/password`: phải nhập mật khẩu hiện tại.
  - Trang "Hồ sơ" hiện thông tin thật từ `sys_admins` (`username`, `name`, `lastLoginAt`).
  - Thêm / khóa admin khác: cần cột trạng thái trên `sys_admins` (migration). Làm nếu cần nhiều admin; không thì để sau.

### 11. Nút "Giả lập quyền quản trị viên" là giả (Đợt 3: đã chốt làm thật theo phương án a)
- **Hiện trạng:** `Tenants/index.tsx:387`, chỉ chạy hiệu ứng tải rồi mở trang đăng nhập tenant-portal.
- **Chọn một:**
  - (a) Làm thật: endpoint cấp token tạm (ví dụ 30 phút) dưới tên chủ salon, ghi nhật ký `WARN`, tenant-portal hiện băng "Đang xem với quyền Super Admin".
  - (b) Bỏ nút.

### 12. Ô "Tìm nhanh…" không hoạt động (Đợt 2)
- **Hiện trạng:** `searchTerm` được truyền qua `App` → `Layout` → `Topbar` nhưng không trang nào dùng.
- **Sửa:** tìm salon (tên / SĐT / chủ) và mở chi tiết salon; hoặc bỏ ô này.

### 13. Danh sách salon không hiện hạn gói (Đợt 2)
- **Sửa:** `GET /super-admin/tenants` trả thêm `planStatus` và `planExpiresAt`; bảng thêm cột "Hạn gói" (có cảnh báo màu khi còn ≤ 7 ngày hoặc đã hết hạn); thêm bộ lọc "Sắp hết hạn" / "Đã hết hạn".

### 14. Hóa đơn không có chứng từ chuyển khoản (KHÔNG LÀM: người dùng quyết định 29/11/2026)
- **Hiện trạng:** salon bấm mua gói chỉ tạo hóa đơn `PENDING`; admin duyệt mà không có gì để đối chiếu.
- **Hướng sửa:**
  - Thêm cột `proof_url` vào `saas_invoices` (migration).
  - Salon tải ảnh chuyển khoản lên khi mua gói; route cần `@AllowWhenTenantSuspended`.
  - Admin xem ảnh trong chi tiết hóa đơn.

### 15. Nhật ký hệ thống hạn chế (Đợt 2)
- **Hiện trạng:** chỉ lấy 200 bản ghi mới nhất (`system.controller.ts:63`), tìm kiếm trên trình duyệt.
- **Sửa:** lọc phía server theo salon / trạng thái / khoảng ngày, kèm phân trang theo con trỏ `createdAt`.

### 16. Khung "Trạng thái kết nối API & đối tác" gây hiểu nhầm (Đợt 2)
- **Hiện trạng:** backend không dùng Twilio / SendGrid / VNPAY ở đâu. Khung này chỉ ping trang chủ công khai (`super-admin.controller.ts:199-201`) rồi hiện "Ổn định". Cấu hình SMS / Email / Thanh toán chỉ lưu, không được dùng.
- **Sửa:** chỉ giữ dòng Database (đổi tên, bỏ chữ "Supabase Connection" cố định); các tích hợp hiện "Chưa tích hợp" thay vì giả trạng thái.

---

## 🟡 Dọn dẹp nhỏ

### 17. Lỗi 4xx thành 500, giá viết cứng (Đợt 1)
- `updatePlan`, `updateTenant`, `deleteTenant`, `getTenants` thiếu `if (error instanceof HttpException) throw error;` hoặc trả 500 khi không tìm thấy bản ghi (P2025 → 404).
- `Tenants/index.tsx:168-184`: giá dự phòng 799k / 349k / 199k viết cứng; bỏ, lấy từ danh sách gói.
- `deleteTenant`: thêm thông báo / sự kiện WebSocket để internal-admin và salon cập nhật.

---

## Ghi chú khi triển khai

- Gom quy tắc gói (dùng thử, trả phí, gia hạn, đổi gói) vào **một module dùng chung** ở backend, dùng cho cả tạo salon, đổi gói và duyệt hóa đơn.
- Đợt 3 có đổi schema (mục 14, và mục 10 nếu làm quản lý nhiều admin): backup DB local → `migrate dev --create-only` → đọc `migration.sql` → áp local → commit. Áp lên Supabase bằng `migrate deploy` khi người dùng duyệt.
- Sau mỗi đợt: merge `dev` → `main` khi người dùng yêu cầu; nhắc kiểm tra bản trên Render / Vercel.
