import { HttpException, HttpStatus } from "@nestjs/common";

/**
 * Tiện ích dùng chung cho API danh sách — quy ước đầy đủ: docs/api-list-convention.md
 *
 * Request:  ?limit=50&cursor=<chuỗi mờ>&from=yyyy-MM-dd&to=yyyy-MM-dd&<bộ lọc riêng>
 * Response: { items: T[], nextCursor: string | null }
 */

export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 200;

/** Có tham số phân trang/khoảng ngày → trả dạng trang; không có → endpoint cũ (mảng đầy đủ) */
export function isPagedRequest(query: Record<string, unknown>): boolean {
  return ["limit", "cursor", "from", "to"].some(
    (k) => query[k] !== undefined && query[k] !== "",
  );
}

export function parseLimit(raw?: string): number {
  if (raw === undefined || raw === "") return DEFAULT_LIMIT;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) {
    throw new HttpException("limit không hợp lệ", HttpStatus.BAD_REQUEST);
  }
  return Math.min(n, MAX_LIMIT);
}

export interface Cursor {
  createdAt: Date;
  id: string;
}

/** Con trỏ = vị trí bản ghi cuối trang (createdAt + id), mã hóa base64url — client coi là chuỗi mờ */
export function encodeCursor(row: { createdAt: Date; id: string }): string {
  return Buffer.from(`${row.createdAt.toISOString()}|${row.id}`).toString(
    "base64url",
  );
}

export function decodeCursor(raw?: string): Cursor | null {
  if (!raw) return null;
  const [iso, id] = Buffer.from(raw, "base64url").toString("utf8").split("|");
  const createdAt = new Date(iso);
  if (!id || Number.isNaN(createdAt.getTime())) {
    throw new HttpException("cursor không hợp lệ", HttpStatus.BAD_REQUEST);
  }
  return { createdAt, id };
}

/**
 * Điều kiện "sau con trỏ" cho thứ tự (createdAt desc, id desc).
 * Dùng kèm orderBy: [{ createdAt: "desc" }, { id: "desc" }].
 */
export function afterCursorWhere(cursor: Cursor | null) {
  if (!cursor) return {};
  return {
    OR: [
      { createdAt: { lt: cursor.createdAt } },
      { createdAt: cursor.createdAt, id: { lt: cursor.id } },
    ],
  };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** from/to (yyyy-MM-dd, tính theo giờ VN, gồm cả hai đầu) → điều kiện cho cột timestamp */
export function vnDateRange(from?: string, to?: string) {
  for (const [name, v] of [
    ["from", from],
    ["to", to],
  ] as const) {
    if (v && !DATE_RE.test(v)) {
      throw new HttpException(
        `${name} không hợp lệ (yyyy-MM-dd)`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }
  if (!from && !to) return undefined;
  const range: { gte?: Date; lt?: Date } = {};
  if (from) range.gte = new Date(`${from}T00:00:00+07:00`);
  if (to) {
    const end = new Date(`${to}T00:00:00+07:00`);
    end.setUTCDate(end.getUTCDate() + 1);
    range.lt = end;
  }
  return range;
}

/** Truy vấn lấy limit + 1 dòng; hàm này cắt về limit và sinh nextCursor nếu còn dữ liệu */
export function toPage<T extends { createdAt: Date; id: string }>(
  rows: T[],
  limit: number,
) {
  const items = rows.slice(0, limit);
  const nextCursor =
    rows.length > limit ? encodeCursor(items[items.length - 1]) : null;
  return { items, nextCursor };
}
