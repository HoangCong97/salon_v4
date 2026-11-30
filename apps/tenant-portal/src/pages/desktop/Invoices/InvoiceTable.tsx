import React, { useEffect, useMemo, useRef } from "react";
import {
  DollarSign,
  CreditCard,
  Globe,
  Store,
  Edit2,
  Trash2,
  Loader2,
} from "lucide-react";
import { formatCurrencyVND } from "@salon/shared-utils";

import { Tooltip } from "../../../components/desktop/ui/Tooltip";
import { getEmployeeColor } from "../POS/POSLeftPanel";

import { Invoice, Staff, Customer } from "./types";

import styles from "./Invoices.module.css";

interface InvoiceTableProps {
  invoices: Invoice[];
  activeStaff: Staff[];
  customers: Customer[];
  onViewDetail: (invoice: Invoice) => void;
  onEditInvoice?: (invoice: Invoice) => void;
  onDeleteInvoice?: (invoiceId: string) => void;
  canEdit?: boolean;
  canDelete?: boolean;
  /** Phân trang: còn trang sau thì tự tải khi cuộn gần cuối bảng */
  hasNextPage?: boolean;
  isFetchingNextPage?: boolean;
  onLoadMore?: () => void;
}

const formatTimeHHMM = (dateStr: string) => {
  const date = new Date(dateStr);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
};

const formatDateDMY = (dateStr: string) => {
  const date = new Date(dateStr);
  return `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}/${date.getFullYear()}`;
};

interface StaffLookup {
  byId: Map<string, Staff>;
  colorById: Map<string, { color: string }>;
}

interface InvoiceRowProps {
  inv: Invoice;
  /** Có giá trị khi đây là hóa đơn đầu tiên của một ngày → chèn dòng phân cách */
  dateSeparator: string | null;
  customerName: string;
  staff: StaffLookup;
  onViewDetail: (invoice: Invoice) => void;
  onEditInvoice?: (invoice: Invoice) => void;
  onDeleteInvoice?: (invoiceId: string) => void;
  canEdit: boolean;
  canDelete: boolean;
}

const StaffAvatars: React.FC<{ items: Invoice["items"]; staff: StaffLookup }> = ({
  items,
  staff,
}) => {
  const staffIds = Array.from(
    new Set(
      items?.map((item) => item.staffId || item.stylist?.id).filter(Boolean),
    ),
  ) as string[];
  if (staffIds.length === 0) {
    return (
      <span style={{ color: "var(--text-muted)", fontSize: "11px" }}>-</span>
    );
  }

  const maxAvatars = 3;
  const displayIds = staffIds.slice(0, maxAvatars);
  const extraCount = staffIds.length - maxAvatars;

  return (
    <div className={styles.avatarList}>
      {displayIds.map((sId, idx) => {
        const sObj = staff.byId.get(sId);
        const empColor = staff.colorById.get(sId) ?? getEmployeeColor(sId);
        const initials = sObj
          ? sObj.name.split(" ").pop()?.substring(0, 2).toUpperCase()
          : "?";

        return (
          <Tooltip key={sId} content={sObj ? sObj.name : "Nhân viên"}>
            {sObj && sObj.avatar ? (
              <img
                src={sObj.avatar}
                alt={sObj.name}
                className={styles.avatarImg}
                style={{
                  marginLeft: idx > 0 ? "-12px" : "0",
                  zIndex: 10 - idx,
                }}
              />
            ) : (
              <div
                className={styles.avatarPlaceholder}
                style={{
                  background: empColor.color,
                  marginLeft: idx > 0 ? "-12px" : "0",
                  zIndex: 10 - idx,
                }}
              >
                {initials}
              </div>
            )}
          </Tooltip>
        );
      })}
      {extraCount > 0 && (
        <Tooltip content={`Và ${extraCount} nhân viên thực hiện khác`}>
          <div className={styles.avatarExtra}>+{extraCount}</div>
        </Tooltip>
      )}
    </div>
  );
};

/**
 * Một dòng hóa đơn. Bọc React.memo để mở chi tiết / tải thêm trang
 * không vẽ lại các dòng đã có.
 */
const InvoiceRow = React.memo(function InvoiceRow({
  inv,
  dateSeparator,
  customerName,
  staff,
  onViewDetail,
  onEditInvoice,
  onDeleteInvoice,
  canEdit,
  canDelete,
}: InvoiceRowProps) {
  const uniqueStaffNames =
    Array.from(
      new Set(
        inv.items
          ?.map((item) => {
            const sObj = staff.byId.get(item.staffId || item.stylist?.id || "");
            return sObj ? sObj.name.split("(")[0].trim() : null;
          })
          .filter(Boolean),
      ),
    ).join(", ") || "Không gán";

  const serviceDetailsStr =
    inv.items
      ?.map(
        (item) => `${item.name}${item.quantity > 1 ? ` x${item.quantity}` : ""}`,
      )
      .join(", ") || "-";

  const totalServicePrice =
    inv.items?.reduce((sum, item) => sum + item.price * item.quantity, 0) ||
    inv.totalPrice ||
    inv.finalAmount;
  const discountAmount = inv.discountAmount || 0;

  return (
    <>
      {dateSeparator && (
        <tr className={styles.dateRow}>
          <td colSpan={10} className={styles.dateCell}>
            📅 Ngày {dateSeparator}
          </td>
        </tr>
      )}
      <tr
        className={`${styles.tableRow} ${styles.clickableRow}`}
        onClick={() => onViewDetail(inv)}
      >
        <td className={styles.tdTime}>{formatTimeHHMM(inv.createdAt)}</td>
        <td className={styles.tdCentered}>
          <div className={styles.avatarContainer}>
            <StaffAvatars items={inv.items} staff={staff} />
          </div>
        </td>
        <td className={styles.tdStaff}>
          <Tooltip content={uniqueStaffNames}>
            <div className={`${styles.textEllipsis} ${styles.widthStaff}`}>
              {uniqueStaffNames}
            </div>
          </Tooltip>
        </td>
        <td className={styles.tdDetails}>
          <Tooltip content={serviceDetailsStr}>
            <div className={`${styles.textEllipsis} ${styles.widthDetails}`}>
              {serviceDetailsStr}
            </div>
          </Tooltip>
        </td>
        <td className={styles.tdTotal}>{formatCurrencyVND(totalServicePrice)}</td>
        <td
          className={`${styles.tdDiscount} ${discountAmount > 0 ? "var(--color-danger)" : ""}`}
          style={{ fontWeight: discountAmount > 0 ? "700" : "400" }}
        >
          {discountAmount > 0 ? `-${formatCurrencyVND(discountAmount)}` : "0đ"}
        </td>
        <td className={styles.tdFinal}>{formatCurrencyVND(inv.finalAmount)}</td>
        <td className={styles.tdCustomer}>
          <Tooltip content={customerName}>
            <div className={`${styles.textEllipsis} ${styles.widthCustomer}`}>
              {customerName}
            </div>
          </Tooltip>
        </td>
        <td className={styles.tdTransaction}>
          <Tooltip
            content={`${inv.paymentMethod === "CASH" ? "Tiền mặt" : "Chuyển khoản"}, ${
              inv.orderSource === "BOOKING" ? "Online" : "Tại quầy"
            }`}
          >
            <div className={styles.transactionIcons}>
              <span
                className={`${styles.txnIcon} ${
                  inv.paymentMethod === "CASH"
                    ? styles.txnIconCash
                    : styles.txnIconTransfer
                }`}
              >
                {inv.paymentMethod === "CASH" ? (
                  <DollarSign size={15} />
                ) : (
                  <CreditCard size={15} />
                )}
              </span>
              <span
                className={`${styles.txnIcon} ${
                  inv.orderSource === "BOOKING"
                    ? styles.txnIconBooking
                    : styles.txnIconWalkin
                }`}
              >
                {inv.orderSource === "BOOKING" ? (
                  <Globe size={15} />
                ) : (
                  <Store size={15} />
                )}
              </span>
            </div>
          </Tooltip>
        </td>
        <td className={styles.actionTd}>
          <div className={styles.actionButtons}>
            {canEdit && onEditInvoice && (
              <Tooltip content="Chỉnh sửa hóa đơn">
                <button
                  type="button"
                  className={`btn btn-secondary ${styles.actionBtn}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onEditInvoice(inv);
                  }}
                >
                  <Edit2 size={12} />
                </button>
              </Tooltip>
            )}
            {canDelete && onDeleteInvoice && (
              <Tooltip content="Xóa hóa đơn">
                <button
                  type="button"
                  className={`btn btn-danger-light ${styles.actionBtn}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteInvoice(inv.id);
                  }}
                >
                  <Trash2 size={12} />
                </button>
              </Tooltip>
            )}
          </div>
        </td>
      </tr>
    </>
  );
});

export const InvoiceTable: React.FC<InvoiceTableProps> = ({
  invoices,
  activeStaff,
  customers,
  onViewDetail,
  onEditInvoice,
  onDeleteInvoice,
  canEdit = false,
  canDelete = false,
  hasNextPage = false,
  isFetchingNextPage = false,
  onLoadMore,
}) => {
  // Tra cứu bằng Map thay cho .find() trên từng dòng
  const staff = useMemo<StaffLookup>(
    () => ({
      byId: new Map(activeStaff.map((s) => [s.id, s])),
      colorById: new Map(
        activeStaff.map((s) => [s.id, getEmployeeColor(s.id, activeStaff)]),
      ),
    }),
    [activeStaff],
  );
  const customerNameById = useMemo(
    () => new Map(customers.map((c) => [c.id, c.name])),
    [customers],
  );

  // Tự tải trang sau khi dòng cuối gần lọt vào khung cuộn của bảng
  const containerRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasNextPage || !onLoadMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !isFetchingNextPage) onLoadMore();
      },
      { root: containerRef.current, rootMargin: "300px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, onLoadMore]);

  let lastDate = "";

  return (
    <div
      ref={containerRef}
      className={`data-table-container ${styles.tableContainer}`}
    >
      <table className="data-table">
        <thead>
          <tr>
            <th className={styles.thTime}>Thời gian</th>
            <th className={styles.thAvatar}>Ảnh nhân viên</th>
            <th className={styles.thStaff}>Nhân viên thực hiện</th>
            <th className={styles.thDetails}>Chi tiết dịch vụ</th>
            <th className={styles.thTotal}>Tổng dịch vụ</th>
            <th className={styles.thDiscount}>Tổng giảm</th>
            <th className={styles.thFinal}>Thanh toán</th>
            <th className={styles.thCustomer}>Khách hàng</th>
            <th className={styles.thTransaction}>Loại giao dịch</th>
            <th className={styles.thAction}>Thao tác</th>
          </tr>
        </thead>
        <tbody>
          {invoices.length === 0 ? (
            <tr>
              <td colSpan={10} className={styles.noDataCell}>
                Không tìm thấy hóa đơn phù hợp với bộ lọc.
              </td>
            </tr>
          ) : (
            invoices.map((inv) => {
              const currentDateStr = formatDateDMY(inv.createdAt);
              const dateSeparator =
                currentDateStr !== lastDate ? currentDateStr : null;
              lastDate = currentDateStr;
              const customerName =
                (inv.customerId && customerNameById.get(inv.customerId)) ||
                inv.customer?.name ||
                "Khách vãng lai";

              return (
                <InvoiceRow
                  key={inv.id}
                  inv={inv}
                  dateSeparator={dateSeparator}
                  customerName={customerName}
                  staff={staff}
                  onViewDetail={onViewDetail}
                  onEditInvoice={onEditInvoice}
                  onDeleteInvoice={onDeleteInvoice}
                  canEdit={canEdit}
                  canDelete={canDelete}
                />
              );
            })
          )}
          {(hasNextPage || isFetchingNextPage) && (
            <tr ref={sentinelRef}>
              <td colSpan={10} className={styles.noDataCell}>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    color: "var(--text-secondary)",
                  }}
                >
                  <Loader2 size={14} className="animate-spin" /> Đang tải thêm
                  hóa đơn...
                </span>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
};
