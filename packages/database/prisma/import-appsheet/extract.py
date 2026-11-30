"""
Trích xuất dữ liệu từ file Excel xuất ra từ AppSheet (Google Sheets) thành JSON chuẩn hóa
để nạp vào một tenant bằng load.ts. Chỉ đọc file Excel, không chạm DB.

Phạm vi: danh mục (dịch vụ + sản phẩm), nhân viên, khách hàng (kèm số dư điểm cuối).
Chỉ giữ chi nhánh còn hoạt động (ACTIVE_BRANCHES); CN 1 và CN -2 đã đóng.

Cách chạy (cần openpyxl):
  python -X utf8 extract.py "<file.xlsx>" "<thư mục xuất>"
"""

import json
import math
import re
import sys
import unicodedata
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path

import openpyxl

ACTIVE_BRANCHES = ["CN 2", "CN 3"]
VN_TZ = timezone(timedelta(hours=7))
FALLBACK_CREATED_AT = "2023-01-01T00:00:00+07:00"

# Tài khoản hệ thống của AppSheet, không phải người thật
SKIP_STAFF_IDS = {"admin", "auto"}

ROLE_MAP = {"Admin": "Admin", "Giám đốc": "Manager", "Nhân viên": "Employee"}
CATEGORY_COLORS = {"Cơ bản": "blue", "Combo": "purple", "Hoá chất": "orange"}
PRODUCT_TYPE = "Sản phẩm"

report: list[str] = []


def log(msg: str) -> None:
    report.append(msg)


def read_sheet(wb, name: str) -> list[dict]:
    """Đọc sheet thành list dict theo dòng tiêu đề; bỏ dòng có cột đầu trống."""
    it = wb[name].iter_rows(values_only=True)
    header = [str(h).replace("\n", " ").strip() if h is not None else None for h in next(it)]
    out = []
    for row in it:
        if not row or row[0] in (None, ""):
            continue
        out.append({h: v for h, v in zip(header, row) if h})
    return out


def text(v) -> str | None:
    if v is None:
        return None
    s = re.sub(r"\s+", " ", str(v)).strip()
    return s or None


def number(v) -> float | None:
    if v is None or v == "":
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = re.sub(r"[^\d.\-]", "", str(v))
    try:
        return float(s)
    except ValueError:
        return None


def phone(v) -> str | None:
    """SĐT bị Sheets lưu dạng số (mất số 0 đầu, thêm .0) → chuỗi 0xxxxxxxxx; số rác → None.
    Số thiếu/thừa một chữ số (9 hoặc 11 số) vẫn giữ để thu ngân còn tìm được khách."""
    if v is None:
        return None
    s = str(v).strip()
    if isinstance(v, float) or re.fullmatch(r"\d+\.0", s):
        s = str(int(float(s)))
    digits = re.sub(r"[\s.\-()]", "", s)
    if not re.fullmatch(r"\+?\d+", digits):
        return None
    # Chỉ coi 84 là mã quốc gia khi có dấu + hoặc đủ 11 số (84 + 9 số);
    # "846488860" là 0846488860 bị mất số 0 đầu
    if digits.startswith("+") or re.fullmatch(r"84\d{9}", digits):
        digits = "0" + digits.lstrip("+")[2:]
    if not digits.startswith("0"):
        digits = "0" + digits
    if not re.fullmatch(r"0\d{8,10}", digits) or re.fullmatch(r"0+|0123456\d*|01{8,}", digits):
        return None
    return digits


def phone_ok(p: str | None) -> bool:
    return bool(p and re.fullmatch(r"0\d{9}", p))


def slug_login(s: str) -> str:
    """ID đăng nhập: chữ thường, bỏ dấu, khoảng trắng → dấu chấm."""
    s = unicodedata.normalize("NFD", s.lower()).replace("đ", "d")
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    return re.sub(r"[^a-z0-9._-]+", ".", s).strip(".")


def email(v) -> str | None:
    s = text(v)
    return s.lower() if s and re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", s) else None


def branches(v) -> list[str]:
    names = [b.strip() for b in str(v or "").split(",")]
    return [b for b in ACTIVE_BRANCHES if b in names]


def price_list(v) -> list[int]:
    seen: list[int] = []
    for part in str(v or "").split(","):
        n = number(part)
        if n is not None and int(n) not in seen:
            seen.append(int(n))
    return seen


def iso_vn(v) -> str | None:
    """Ngày giờ trong Sheets là giờ VN → ISO có múi giờ +07:00."""
    if isinstance(v, datetime):
        return v.replace(tzinfo=VN_TZ).isoformat()
    return None


# ---------------------------------------------------------------- Danh mục
def extract_catalog(rows: list[dict]):
    services, products = [], []
    for r in rows:
        name = text(r.get("Danh mục"))
        kind = text(r.get("Loại dịch vụ"))
        br = branches(r.get("Chi nhánh"))
        if not name:
            continue
        if not br:
            log(f"- Danh mục bỏ qua `{name}`: không thuộc chi nhánh nào còn hoạt động")
            continue
        prices = {b: number(r.get(f"Đơn giá {b}")) for b in br}
        active = text(r.get("Trạng thái")) == "Hoạt động"
        discount = int(number(r.get("Giảm giá")) or 0)
        extra = price_list(r.get("Đơn giá khác"))

        # Cùng giá ở mọi chi nhánh đang hoạt động → một bản ghi dùng chung (branch = null)
        if len(br) == len(ACTIVE_BRANCHES) and len(set(prices.values())) == 1:
            targets = [(None, prices[br[0]])]
        else:
            targets = [(b, prices[b]) for b in br]

        for branch, price in targets:
            if price is None:
                log(f"- `{name}` ({branch}): thiếu đơn giá, lấy 0")
                price = 0
            item = {"name": name, "branch": branch, "price": int(price), "isActive": active}
            if kind == PRODUCT_TYPE:
                products.append({**item, "discountAmount": discount})
            else:
                if kind not in CATEGORY_COLORS:
                    log(f"- `{name}`: loại dịch vụ lạ `{kind}`")
                services.append({
                    **item,
                    "category": kind,
                    "discountAmount": discount,
                    "additionalPrices": extra,
                    "duration": 30,
                })
    categories = [{"name": k, "color": c} for k, c in CATEGORY_COLORS.items()
                  if any(s["category"] == k for s in services)]
    return categories, services, products


# ---------------------------------------------------------------- Nhân viên
def extract_staff(rows: list[dict]):
    staff, seen = [], set()
    for r in rows:
        raw_id = text(r.get("ID"))
        login = slug_login(raw_id) if raw_id else None
        status_raw = text(r.get("Trạng thái"))
        if not login or login in SKIP_STAFF_IDS or status_raw == "Ẩn danh":
            log(f"- Nhân viên bỏ qua `{raw_id}`: tài khoản hệ thống/ẩn danh của AppSheet")
            continue
        if login in seen:
            log(f"- Nhân viên bỏ qua `{raw_id}`: trùng ID đăng nhập")
            continue
        seen.add(login)

        br = branches(r.get("Chi nhánh làm việc")) or branches(r.get("Chi nhánh hiện tại"))
        role_raw = text(r.get("Quyền"))
        active = status_raw == "Hoạt động"
        rate = number(r.get("Chiết khấu tối đa"))
        item = {
            "loginId": login,
            "name": text(r.get("Tên nhân viên")) or raw_id,
            "email": email(r.get("Email")),
            "phone": phone(r.get("SĐT")),
            "sex": text(r.get("Giới tính")) if text(r.get("Giới tính")) in ("Nam", "Nữ") else None,
            "baseSalary": int(number(r.get("Lương cơ bản")) or 0),
            "role": ROLE_MAP.get(role_raw, "Employee"),
            "status": "ACTIVE" if active else "INACTIVE",
            "branches": br,
            # Chỉ để tham khảo khi cấu hình hoa hồng, load.ts không nạp
            "appsheetCommissionRate": round(rate, 4) if rate is not None else None,
        }
        if not br:
            log(f"- Nhân viên `{login}`: không thuộc chi nhánh nào còn hoạt động → không gán chi nhánh")
        if login != raw_id:
            log(f"- Nhân viên `{raw_id}` → ID đăng nhập `{login}` (chuẩn hóa)")
        staff.append(item)
    return staff


# ---------------------------------------------------------------- Khách hàng
def extract_customers(rows: list[dict]):
    by_phone: dict[str, dict] = {}
    no_phone: list[dict] = []
    dup_count = 0
    for r in rows:
        pts = number(r.get("Điểm khả dụng")) or 0
        points = max(0, math.floor(pts + 1e-9))
        if pts < 0:
            log(f"- Khách `{text(r.get('ID'))}`: điểm khả dụng âm ({pts:g}) → 0")
        name_raw, phone_raw = text(r.get("Tên")), r.get("SĐT")
        # Nhập ngược cột: tên là số điện thoại, SĐT là chữ
        if not phone(phone_raw) and phone(name_raw):
            log(f"- Khách `{text(r.get('ID'))}`: đảo tên/SĐT bị nhập ngược (`{name_raw}` / `{text(phone_raw)}`)")
            name_raw, phone_raw = text(phone_raw), name_raw
        c = {
            "appsheetId": text(r.get("ID")),
            "name": name_raw or "Chưa có tên",
            "phone": phone(phone_raw),
            "points": points,
            # Ô ngày hỏng (chỉ còn giờ) → lấy lần đến gần nhất, cuối cùng là mốc cố định
            # để load.ts nhận ra khách không SĐT khi chạy lại
            "createdAt": iso_vn(r.get("Thời điểm bắt đầu")) or iso_vn(r.get("Thời điểm gần nhất")) or FALLBACK_CREATED_AT,
            "lastVisitAt": iso_vn(r.get("Thời điểm gần nhất")),
            # Thông tin tham khảo, schema hiện chưa có cột tương ứng
            "totalSpent": int(number(r.get("Chi tiêu")) or 0),
            "tier": text(r.get("Hạng")),
            "invoiceCount": int(number(r.get("Số lượng hóa đơn")) or 0),
        }
        raw_phone = text(phone_raw)
        if raw_phone and not c["phone"]:
            log(f"- Khách `{c['appsheetId']}` ({c['name']}): SĐT rác `{raw_phone}` → bỏ SĐT")
        elif c["phone"] and not phone_ok(c["phone"]):
            log(f"- Khách `{c['appsheetId']}` ({c['name']}): SĐT có thể sai `{c['phone']}` (không đủ 10 số) → vẫn giữ")
        if not c["phone"]:
            no_phone.append(c)
            continue
        prev = by_phone.get(c["phone"])
        if not prev:
            by_phone[c["phone"]] = c
            continue
        # Trùng SĐT: gộp, giữ tên của lần đến gần nhất, cộng điểm, lấy ngày bắt đầu sớm nhất
        dup_count += 1
        newer, older = (c, prev) if (c["lastVisitAt"] or "") > (prev["lastVisitAt"] or "") else (prev, c)
        merged = {
            **newer,
            "points": prev["points"] + c["points"],
            "createdAt": min(x for x in (prev["createdAt"], c["createdAt"], "9") if x) if (prev["createdAt"] or c["createdAt"]) else None,
            "totalSpent": prev["totalSpent"] + c["totalSpent"],
            "invoiceCount": prev["invoiceCount"] + c["invoiceCount"],
            "mergedFrom": [*(prev.get("mergedFrom") or [prev["appsheetId"]]), c["appsheetId"]],
        }
        by_phone[c["phone"]] = merged
        log(f"- Gộp khách trùng SĐT {c['phone']}: `{older['name']}` + `{newer['name']}` → `{newer['name']}`, điểm {merged['points']}")
    customers = list(by_phone.values()) + no_phone
    return customers, dup_count, len(no_phone)


def main() -> None:
    src, out_dir = Path(sys.argv[1]), Path(sys.argv[2])
    out_dir.mkdir(parents=True, exist_ok=True)
    wb = openpyxl.load_workbook(src, read_only=True, data_only=True)

    log("## Danh mục")
    categories, services, products = extract_catalog(read_sheet(wb, "Danh Mục"))
    log("\n## Nhân viên")
    staff = extract_staff(read_sheet(wb, "Nhân Viên"))
    log("\n## Khách hàng")
    cust_rows = read_sheet(wb, "Khách Hàng")
    customers, dups, no_phone = extract_customers(cust_rows)

    data = {
        "source": src.name,
        "extractedAt": datetime.now(VN_TZ).isoformat(timespec="seconds"),
        "branches": ACTIVE_BRANCHES,
        "categories": categories,
        "services": services,
        "products": products,
        "staff": staff,
        "customers": customers,
    }
    for key in ("categories", "services", "products", "staff", "customers"):
        (out_dir / f"{key}.json").write_text(json.dumps(data[key], ensure_ascii=False, indent=1), "utf-8")
    meta = {k: data[k] for k in ("source", "extractedAt", "branches")}
    (out_dir / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1), "utf-8")

    st = Counter(s["status"] for s in staff)
    rl = Counter(s["role"] for s in staff if s["status"] == "ACTIVE")
    summary = [
        f"# Báo cáo trích xuất — {src.name}",
        f"Thời điểm: {meta['extractedAt']} · Chi nhánh giữ lại: {', '.join(ACTIVE_BRANCHES)}",
        "",
        "| Loại | Số lượng |",
        "|---|---|",
        f"| Nhóm dịch vụ | {len(categories)} |",
        f"| Dịch vụ (bản ghi) | {len(services)} — dùng chung: {sum(1 for s in services if not s['branch'])}, riêng chi nhánh: {sum(1 for s in services if s['branch'])}, đang ngừng: {sum(1 for s in services if not s['isActive'])} |",
        f"| Sản phẩm (kho) | {len(products)} |",
        f"| Nhân viên | {len(staff)} — hoạt động: {st['ACTIVE']} ({', '.join(f'{k} {v}' for k, v in rl.items())}), nghỉ việc: {st['INACTIVE']} |",
        f"| Khách hàng | {len(customers)} (từ {len(cust_rows)} dòng; gộp {dups} trùng SĐT; {no_phone} không có SĐT) |",
        f"| Tổng điểm khách | {sum(c['points'] for c in customers):,} — {sum(1 for c in customers if c['points'] > 0)} khách có điểm |",
        "",
        "# Chi tiết xử lý",
        "",
    ]
    (out_dir / "report.md").write_text("\n".join(summary + report) + "\n", "utf-8")
    print("\n".join(summary))


if __name__ == "__main__":
    main()
