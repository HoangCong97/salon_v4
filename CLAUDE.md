# CLAUDE.md — SaaS Salon Monorepo (salon_v4)

Hướng dẫn cho AI agent làm việc trong repo này. Viết theo **code thực tế hiện tại**; khi tài liệu cũ trong `.agents/rules/`, `GEMINI.md`, `.cursorrules` mâu thuẫn với file này hoặc với code, **làm theo code và file này** (xem mục 9).

Giao diện, thông báo lỗi, comment trong code: **tiếng Việt**. Trả lời người dùng bằng tiếng Việt.

---

## 1. Bản đồ dự án

pnpm workspace + turbo. Tên package dùng cho `pnpm --filter`:

| Thư mục | Package | Công nghệ | Cổng mặc định |
|---|---|---|---|
| `apps/backend-api` | `backend-api` | NestJS 10 + Prisma + `ws` | 3000 |
| `apps/internal-admin` | `internal-admin` | Vite + React (Super Admin) | 3001 |
| `apps/tenant-portal` | `tenant-portal` | Vite + React + Zustand + TanStack Query v5 + Tailwind | 3002 |
| `apps/customer-booking` | `customer-booking` | Next.js App Router (khách đặt lịch, công khai) | 3003 |
| `packages/database` | `@salon/database` | Prisma schema, client dùng chung, seed | — |
| `packages/shared-utils` | `@salon/shared-utils` | Hàm thuần (format tiền/ngày, `formatTimeAgo`…) | — |
| `packages/shared-types` | `@salon/shared-types` | Kiểu dùng chung | — |

- Không import chéo giữa các `apps/*`; thứ dùng chung đặt vào `packages/*`.
- Frontend **không** import `@salon/database`.
- `tenant-portal` resolve `@salon/shared-utils` qua `dist/` → sửa shared-utils xong phải build lại: `pnpm --filter @salon/shared-utils exec tsc`. `internal-admin` đọc thẳng `src/` (tsconfig paths).

## 2. Lệnh thường dùng

```bash
pnpm install                                   # sau mỗi lần pull có đổi package.json
pnpm --filter backend-api exec tsc --noEmit -p .
pnpm --filter tenant-portal exec tsc --noEmit -p .
pnpm --filter internal-admin exec tsc --noEmit -p .
pnpm --filter backend-api exec nest build      # backend chạy từ dist/
```

- Script `lint` của các app chỉ là `echo` — **typecheck là bước kiểm tra bắt buộc**, không có lint thật.
- Không có test tự động. Kiểm chứng bằng: typecheck, gọi API thật (curl/node script), chụp màn hình Chrome headless qua CDP cho thay đổi giao diện.

## 3. Database & môi trường — ĐỌC KỸ

- **Supabase cũ đã hỏng, không dùng nữa.** `.env` gốc (gitignored) vẫn còn trỏ `DATABASE_URL` tới Supabase cũ — **không dùng** giá trị đó, không chạy lệnh nào vào đó. Sau này sẽ tạo Supabase mới và dựng schema bằng `prisma migrate deploy` (xem `docs/db-refactor-plan.md`, mục "Khi kết nối Supabase mới").
- DB làm việc duy nhất hiện tại là **Postgres local**: `postgresql://postgres:1@localhost:5432/salon_v4_local`. Mọi lệnh Prisma phải đặt cả hai biến (đặt riêng từng `export`, vì `B="$A"` trong cùng lệnh sẽ rỗng):
  ```bash
  export DATABASE_URL="postgresql://postgres:1@localhost:5432/salon_v4_local"
  export DIRECT_DATABASE_URL="$DATABASE_URL"
  ```
- Schema được quản lý bằng **`prisma migrate`** (thư mục `packages/database/prisma/migrations/`, migration nền `0_init`). **Không dùng `db push` nữa** — nó đổi DB mà không để lại migration, làm lệch lịch sử. Quy trình đổi schema (chạy trong `packages/database`):
  1. Backup DB local (xem dưới).
  2. Sửa `schema.prisma` → `npx prisma migrate dev --create-only --name <ten_ngan>` → **đọc file `migration.sql` vừa sinh**; có `DROP`/đổi kiểu/mất dữ liệu thì hỏi người dùng trước.
  3. `npx prisma migrate dev` để áp lên DB local (tự generate client; nhớ dừng backend trước — mục 6).
  4. Commit cả `schema.prisma` lẫn thư mục migration mới. Không sửa migration đã commit.
  - Nếu `migrate dev` đòi **reset** (báo drift) → **dừng lại, không đồng ý**: reset xóa sạch dữ liệu local. Tìm nguyên nhân lệch (`npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --script`).
  - `--create-only` luôn tạo file kể cả khi không có gì đổi ("This is an empty migration") — xóa file rỗng đó.
  - DB triển khai (Supabase mới khi có) chỉ dùng `npx prisma migrate deploy`.
  - Script tắt: `pnpm --filter @salon/database db:migrate | db:deploy | db:status | db:seed:system`.
- Ràng buộc duy nhất có điều kiện (partial unique index, Prisma 5 chưa khai báo được) **viết tay trong `migration.sql`** và ghi comment ở model — hiện có `users (tenant_id, login_id)` và `customers (tenant_id, phone)`, chỉ áp cho bản ghi chưa xóa. Prisma không coi chúng là lệch. Không thêm `@@unique` trùng. Ở backend bắt lỗi trùng bằng `isUniqueViolation(error, "<cột>")` (`src/prisma-errors.ts`) → trả `409`.
- Ràng buộc `CHECK` cho các cột trạng thái/phương thức thanh toán và `users.login_id` cũng **viết tay trong `migration.sql`** (Prisma 5 không khai báo được, không gây drift). Danh sách giá trị hợp lệ và nhãn hiển thị dùng chung đặt tại `@salon/shared-types` (`packages/shared-types/src/constants.ts`); sửa file này xong nhớ chạy `pnpm --filter @salon/shared-types build`. Ở backend kiểm tra input trước khi ghi bằng `assertInList(...)` (`src/prisma-errors.ts`) → trả `400`.
- Default của cột mảng `Decimal[]`: viết bằng `dbgenerated("<dạng Postgres lưu>")`, không dùng `@default([])` — Postgres tự viết lại biểu thức nên Prisma sẽ báo lệch mãi (xem `services.additionalPrices`).
- Backup local trước khi đổi cấu trúc: `pg_dump` (PostgreSQL 18, `C:/Program Files/PostgreSQL/18/bin`) ra `D:/WorkSpace/web-project/db-backups/` (ngoài repo).
- Seed:
  - `prisma/seed.ts` (dev) **xóa và tạo lại** dữ liệu mẫu — không chạy trên DB đang có dữ liệu thật.
  - `prisma/seed-system-data.ts` chạy lại an toàn (chỉ thêm khi thiếu): gói SaaS, quyền chuẩn, Super Admin, thông báo chào mừng, băm mật khẩu chữ thường còn sót — kèm **dữ liệu mẫu** cho dev (cấu hình tích hợp giả, nhật ký/thông báo mẫu, tài khoản ngân hàng mặc định cho chi nhánh). Chạy riêng: `pnpm --filter @salon/database db:seed:system`; môi trường thật thêm `-- --no-sample` (hoặc `SEED_SAMPLE_DATA=false` / `NODE_ENV=production`). Gói/quyền mặc định thêm vào đây, không thêm vào `seed.ts`.
- Biến môi trường backend: `JWT_SECRET` (≥32 ký tự, bắt buộc ở production), `CORS_ORIGINS` (phân tách dấu phẩy, bắt buộc ở production), `SUPER_ADMIN_USERNAME`/`SUPER_ADMIN_PASSWORD` (dùng khi seed). Không ghi secret vào code hay commit.
- Tài khoản seed: tenant `0971218625`, login `0971218625` (chủ salon) hoặc `tien.le` (nhân viên), mật khẩu `123456`. Đăng nhập nhanh qua **Dev Tools › Tài khoản** (Ctrl+Shift+D) — không đưa lại thông tin này lên trang đăng nhập.

## 4. Backend (`apps/backend-api`)

Quy ước **thực tế** (làm theo code xung quanh):
- Controller đặt phẳng trong `src/*.controller.ts`, gọi trực tiếp `prisma` từ `@salon/database`, đăng ký trong `app.module.ts`. Chưa có tầng service/repository/DTO, chưa cài `class-validator` — không tự dựng kiến trúc mới cho một thay đổi nhỏ.
- Lỗi: ném `HttpException` với thông báo tiếng Việt; trong `catch` phải `if (error instanceof HttpException) throw error;` trước khi bọc lỗi 500, để không biến 400/404 thành 500.
- Giờ Việt Nam: lưu UTC, tính khoảng ngày/tháng theo `+07:00` (xem `reports.controller.ts`).
- API danh sách có thể lớn dần: lọc + phân trang ở server theo **`docs/api-list-convention.md`** (`limit/cursor/from/to` → `{ items, nextCursor }`, tổng hợp qua `…/summary`, helper `src/list-query.ts`). Không thêm endpoint trả toàn bộ bảng rồi lọc trên client.
- Ghi nhật ký & thông báo qua `src/system-log.ts`: `writeAuditLog(...)` cho thao tác quan trọng (đăng nhập, đổi gói, duyệt hóa đơn, sửa cấu hình…), `createNotification(gateway, ...)` cho thông báo (tenantId `null` = Super Admin).
- WebSocket (`notification.gateway.ts`): `broadcastToTenant(tenantId, …)` cho sự kiện của một salon; `broadcast(event, data, tenantId?)` chỉ tới Super Admin + đúng salon liên quan. **Không** phát dữ liệu của salon này tới salon khác. Sự kiện tenant-portal lắng nghe nằm trong `hooks/useWebSocketSync.ts`.

### Bảo mật — không được làm yếu đi
- `security/auth.guard.ts` là guard toàn cục: mọi route cần Bearer token trừ khi gắn `@Public()` (hiện chỉ `AuthController`, `CustomerPortalController`, `AppController`). Route mới **mặc định được bảo vệ** — chỉ thêm `@Public()` khi thật sự công khai.
- Token nhân viên chỉ truy cập `:tenantId` của chính salon; `/api/super-admin/*` chỉ token admin. Đặt tên tham số đúng là `tenantId` để guard kiểm tra được.
- Danh tính người gọi lấy từ `req.auth` (payload JWT). Header `x-user-id`/`x-user-status` do guard ghi đè — không tin giá trị client gửi.
- Mật khẩu: `hashPassword`/`verifyPassword` trong `security/password.ts`; **không bao giờ** trả trường `password` về client (`withoutPassword`).
- Upload chỉ nhận ảnh PNG/JPG/WEBP/GIF ≤ 5MB, kiểm tra magic bytes, làm sạch tên thư mục.
- Không gọi dịch vụ AI trả phí (đã bỏ DeepSeek khỏi import). Muốn thêm thì hỏi người dùng trước.
- **Lỗ hổng còn mở**: backend chưa kiểm tra quyền theo vai trò (`staff.view`, `invoice.view`…) — quyền mới chỉ ẩn/hiện ở UI. Endpoint nhạy cảm mới nên tự kiểm tra vai trò.

## 5. Frontend

### tenant-portal
- Gọi API qua `utils/apiClient.ts` (`api.get/post/...`) hoặc `authFetch` (`utils/authToken.ts`) — **không** dùng `fetch` trần tới backend (thiếu token → 401 → tự đăng xuất).
- Server state: TanStack Query, key lấy từ `utils/queryKeys.ts`; WebSocket event → `invalidateQueries` trong `useWebSocketSync`.
- **Không dùng dữ liệu mock/viết cứng** trong UI (số liệu, danh sách, biểu đồ, tài khoản ngân hàng…). Dữ liệu phải đến từ DB qua API; trạng thái rỗng hiển thị "Chưa có dữ liệu".
- Styling: Tailwind cho code mới (bắt buộc với mobile); desktop còn CSS Modules cũ. Tailwind đặt `preflight: false` → `button`/`input` giữ style trình duyệt, phải tự reset (`border-0 bg-transparent font-[inherit]`…).
- Thang z-index: nội dung trang ≤ 201 · Topbar 300 · Sidebar 400 · modal/overlay toàn màn hình ≥ 1000 · Dev Tools 2147483000. Giữ đúng thang khi thêm lớp nổi.
- Dev Tools (`src/devtools/`) chỉ nạp khi `import.meta.env.DEV`, không vào bản production — thứ chỉ phục vụ dev đặt ở đây, không đặt lên UI thật.
- Ràng buộc mobile: input ≥ 16px, vùng chạm ≥ 44px, `hover:` chỉ cho thiết bị có chuột.

### internal-admin
- Bắt buộc đăng nhập Super Admin (bảng `sys_admins`); gọi API qua `adminFetch` (`utils/adminAuth.ts`), token trong sessionStorage.

### customer-booking
- Chỉ gọi `/api/customer-portal/*` (công khai). Không thêm endpoint lộ dữ liệu nội bộ vào đây.

## 6. Bẫy trên máy dev Windows

- **Prisma generate lỗi `EPERM ... query_engine-windows.dll.node`**: backend đang chạy giữ file engine → dừng backend, generate, rồi build + chạy lại.
- **Chạy backend từ dist**: đã khai báo `express` trực tiếp trong `apps/backend-api/package.json` nên `node dist/main.js` chạy độc lập không cần `NODE_PATH`:
  ```bash
  DATABASE_URL=... DIRECT_DATABASE_URL=... PORT=3000 node dist/main.js
  ```
  Backend chạy từ `dist/` không tự cập nhật — sửa code backend xong phải `nest build` và khởi động lại.
- **Vite đôi khi phục vụ module cũ** sau khi file bị ghi bằng script → kiểm tra bằng `curl http://localhost:<port>/src/<file>`; nếu cũ thì khởi động lại Vite (`--force`).
- **Git Bash đổi tham số dạng `/path`** thành đường dẫn Windows → đặt `MSYS_NO_PATHCONV=1` khi truyền route như `/branches` cho script.
- Sau khi kéo code có đổi `package.json` mà quên `pnpm install`, Tailwind không biên dịch → giao diện mất style hoàn toàn.
- Tiến trình do người khác/phiên khác khởi động: hỏi trước khi dừng.

## 7. Git

- Nhánh: `main` (ổn định), `dev` (làm việc hằng ngày). Làm trên `dev` hoặc nhánh tính năng; merge vào `main` khi người dùng yêu cầu (ưu tiên fast-forward).
- Commit theo Conventional Commits (`feat(scope): …`, `fix(…)`, `refactor(…)`, `style(…)`), chia commit theo chủ đề.
- Không commit: `.env*`, `apps/backend-api/uploads/` (file người dùng tải lên), dữ liệu cá nhân, secret.
- Chỉ commit/push/merge khi người dùng yêu cầu. File có thay đổi mà bạn không sửa → xem diff và hỏi/ghi chú trước khi đưa vào commit.

## 8. Trước khi báo hoàn thành

- [ ] Typecheck đạt cho mọi app bị ảnh hưởng (và build lại `shared-utils` nếu có sửa).
- [ ] Đổi schema: đã backup, tạo migration bằng `migrate dev`, đọc `migration.sql`, áp lên **DB local**, commit thư mục migration, cập nhật seed nếu cần.
- [ ] Backend: đã `nest build`, chạy lại và gọi thử endpoint thật (kể cả trường hợp 401/403/400).
- [ ] UI: đã chụp màn hình kiểm tra; có đủ trạng thái tải/rỗng/lỗi; không còn số liệu viết cứng.
- [ ] Không làm yếu cơ chế bảo mật ở mục 4; không lộ `password`/secret trong response hay log.
- [ ] Báo rõ phần nào đã kiểm chứng, phần nào chưa.

## 9. Tài liệu cũ và độ lệch so với code

`GEMINI.md`, `.cursorrules`, `.agents/AI_CONTEXT.md`, `.agents/rules/*.md`, `.agents/skills/*` vẫn có ích về nghiệp vụ (xoay tua thợ, phân quyền động, đồng bộ realtime) nhưng có các điểm **không khớp code**:
- Kiến trúc `src/modules/<feature>/controller|service|repository|dto`, `class-validator`, `ConfigService`, `Logger` thay `console.log` → là **định hướng**, code hiện tại chưa theo. Áp dụng cho module lớn viết mới nếu người dùng đồng ý; sửa nhỏ thì theo code xung quanh.
- `prisma migrate dev` → **đã đúng** từ khi có migration nền `0_init` (mục 3); riêng lệnh `prisma migrate dev --name` trong tài liệu cũ nên thêm bước backup và đọc `migration.sql` trước khi áp.
- Đường dẫn `c:/Workspace/salon_v4` và tên `@salon/backend-api`, `@salon/tenant-portal` → sai; dùng bảng ở mục 1.
- Biến môi trường API cho frontend: `tenant-portal` và `internal-admin` đọc `VITE_API_BASE_URL` / `VITE_WS_URL` (mặc định fallback về `:3000`), `customer-booking` đọc `NEXT_PUBLIC_API_URL` (mặc định `http://localhost:3000/api`).
- Nhắc tới CodeGraph MCP (`codegraph_explore`) chỉ áp dụng khi MCP đó có sẵn trong phiên.
