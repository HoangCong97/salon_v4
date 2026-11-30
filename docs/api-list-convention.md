# Quy ước API danh sách (lọc + phân trang)

Áp dụng cho mọi endpoint trả về danh sách có thể lớn dần theo thời gian (hóa đơn, lịch hẹn, khách hàng, kho, nhật ký…). Mẫu đầu tiên: `GET /api/tenants/:tenantId/branches/:branchId/invoices` (`apps/backend-api/src/invoice.controller.ts`).

**Mục tiêu:** dung lượng mỗi lần tải không phụ thuộc tổng số bản ghi. Không tải hết về rồi lọc trên trình duyệt.

## 1. Request

| Tham số | Kiểu | Ý nghĩa |
|---|---|---|
| `limit` | số nguyên | Số bản ghi mỗi trang. Mặc định `50`, tối đa `200` (vượt quá thì cắt về 200). `< 1` hoặc không phải số → `400`. |
| `cursor` | chuỗi | Con trỏ trang sau, lấy từ `nextCursor` của lần gọi trước. Client coi là **chuỗi mờ**: không tự tạo, không phân tích. Sai định dạng → `400`. |
| `from`, `to` | `yyyy-MM-dd` | Khoảng ngày theo **giờ Việt Nam**, tính cả hai đầu. Sai định dạng → `400`. |
| `q` | chuỗi | Tìm kiếm tự do (tên, số điện thoại…), nếu endpoint hỗ trợ. |
| bộ lọc riêng | chuỗi | Ví dụ `staffId`, `customerId`, `paymentMethod`, `status`. Giá trị thuộc danh sách cố định kiểm tra bằng `assertInList` → `400`. Bỏ trống = không lọc (client không gửi giá trị `ALL`). |

## 2. Response

```json
{ "items": [ ... ], "nextCursor": "MjAyNi0xMS0zMFQxMDowMDowMC4wMDBafGFiYy0xMjM" }
```

- `nextCursor: null` nghĩa là đã hết dữ liệu.
- **Không** trả tổng số bản ghi trong trang (`COUNT(*)` trên bảng lớn tốn kém). Cần số liệu tổng (số lượng, doanh thu…) thì làm endpoint riêng `GET …/summary` (mục 4).

## 3. Thứ tự và con trỏ

- Sắp xếp ổn định theo `(createdAt desc, id desc)`. Phải có `id` để phân định các bản ghi trùng `createdAt`.
- Con trỏ = `createdAt` + `id` của bản ghi cuối trang, mã hóa base64url.
- Không dùng `skip/offset`: offset chậm dần theo số trang, và bị trùng hoặc sót dòng khi có bản ghi mới chen vào trong lúc người dùng đang cuộn.
- Cần index tương ứng, ví dụ `@@index([tenantId, branchId, createdAt])`.

Muốn sắp theo cột khác (tên, giá…) thì con trỏ phải chứa giá trị cột đó cùng `id`. Hàm hiện tại chỉ hỗ trợ `createdAt`, nên mở rộng khi thực sự cần.

## 4. Tổng hợp: `GET …/summary`

- Nhận **cùng bộ lọc** với danh sách (không có `limit`/`cursor`) và tính trong DB (`groupBy`/`aggregate`).
- Kết quả đúng cho **toàn bộ** tập đã lọc, không chỉ các trang đã tải.
- Dùng cho thẻ thống kê, số đếm trên menu (ví dụ "số hóa đơn hôm nay" ở Sidebar).
- Khai báo route `summary` **trước** các route `:id` cùng tiền tố.

### Tổng hợp theo ngày: `GET …/daily-summary`

Danh sách cuộn vô hạn có tiêu đề nhóm theo ngày (ví dụ "11 HĐ • 660.000" trên mobile). Ngày ở cuối trang có thể mới tải một phần, nên số liệu của tiêu đề lấy từ server:
- Bắt buộc `from`/`to` = khoảng ngày đang hiển thị, để không quét cả bảng.
- Trả `[{ date, count, totalNet }]` theo ngày giờ VN.

## 5. Backend: `src/list-query.ts`

```ts
const limit = parseLimit(query.limit);              // 50 mặc định, tối đa 200
const cursor = decodeCursor(query.cursor);          // 400 nếu sai
const rows = await prisma.x.findMany({
  where: { AND: [buildWhere(tenantId, query), afterCursorWhere(cursor)] },
  orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  take: limit + 1,                                  // lấy dư 1 dòng để biết còn trang sau
});
return toPage(rows, limit);                         // { items, nextCursor }
```

- Gom điều kiện lọc vào một hàm `buildWhere(...)` để danh sách, `/summary` và `/daily-summary` dùng chung.
- Tìm kiếm `q`: `contains` + `mode: "insensitive"` trên các cột text. Cột chỉ lưu id (ví dụ `invoice_items.item_id`) thì tra id từ bảng danh mục theo tên trước. Xem `buildSearchWhere` trong `invoice.controller.ts`.
- Khoảng ngày dùng `vnDateRange(from, to)`.
- Lỗi: giữ quy tắc chung, `if (error instanceof HttpException) throw error;` trước khi bọc thành 500.

### Tương thích ngược

Endpoint cũ trả mảng đầy đủ. Trong lúc chuyển đổi:
- Có ít nhất một tham số `limit`/`cursor`/`from`/`to` (`isPagedRequest`) thì trả dạng trang.
- Không có tham số nào thì giữ hành vi cũ.
- Ghi chú ở endpoint những màn hình còn dùng cách cũ, và bỏ nhánh cũ khi đã chuyển hết.

Hóa đơn: cả desktop và mobile đã chuyển sang phân trang, frontend không còn gọi kiểu cũ. Nhánh cũ ở backend chỉ giữ cho các bản app cũ còn mở trên máy người dùng; bỏ đi sau khi triển khai ổn định.

## 6. Frontend (tenant-portal)

- **Danh sách:** `useInfiniteQuery`.
  - `initialPageParam: null`, `getNextPageParam: (p) => p.nextCursor`, `placeholderData: keepPreviousData` (đổi bộ lọc không làm trống bảng).
  - Ví dụ: `pages/desktop/Invoices/useInvoices.ts`.
- **Query key** chứa object bộ lọc, đặt dưới khóa gốc của tài nguyên để `invalidateQueries(queryKeys.x.all(...))` (POS, WebSocket) làm mới cả danh sách lẫn summary.
  - Ví dụ: `queryKeys.invoices.page(tenantId, branchId, filters)` và `queryKeys.invoices.summary(...)`.
- **Tải thêm:** `IntersectionObserver` theo dõi một dòng cuối bảng, với `root` là khung cuộn của bảng và `rootMargin: "300px"`.
  - Ví dụ: `InvoiceTable.tsx` (desktop), `MobileInvoiceList.tsx` (mobile).
- **Tìm kiếm:** chờ người dùng ngừng gõ 300ms rồi mới gửi `q`. Đổi từ khóa hoặc bộ lọc thì cuộn danh sách về đầu.
- **Hiệu năng vẽ:**
  - Tra cứu tên (nhân viên, khách, dịch vụ) bằng `Map` dựng một lần, không `.find()` trong vòng lặp.
  - Dòng bảng bọc `React.memo`; handler truyền xuống dùng `useCallback` hoặc setter của `useState`.
  - Giữ nguyên tham chiếu object đã xử lý giữa các lần tải trang (cache `WeakMap` theo object gốc).
- **Không** lưu danh sách lớn vào `localStorage`: `JSON.stringify` chặn giao diện và dễ vượt hạn mức ~5MB. TanStack Query đã giữ dữ liệu trong bộ nhớ khi chuyển trang. Chỉ lưu danh mục nhỏ (nhân viên, dịch vụ…).
- **Hiển thị:**
  - Chân bảng ghi "Đã tải X/Y". Y lấy từ `/summary`.
  - Trạng thái rỗng: "Chưa có dữ liệu" hoặc "Không tìm thấy … phù hợp với bộ lọc".

## 7. Checklist khi chuyển một màn hình sang quy ước này

- [ ] Endpoint nhận `limit/cursor/from/to` cùng bộ lọc riêng, trả `{ items, nextCursor }`; tham số sai trả `400`.
- [ ] Có index phù hợp với `where` + `orderBy`.
- [ ] Số liệu tổng lấy từ `/summary`, không cộng dồn trên client.
- [ ] Frontend dùng `useInfiniteQuery`, bỏ lọc phía client.
- [ ] Kiểm chứng bằng API thật: đi hết các trang không trùng và không sót dòng; tổng khớp với `/summary`.
