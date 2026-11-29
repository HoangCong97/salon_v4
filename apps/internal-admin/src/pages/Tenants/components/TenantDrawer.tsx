import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Clock,
  Sparkles,
  Edit,
  Lock,
  Unlock,
  Trash2,
  Receipt,
} from "lucide-react";
import { formatDateVN, formatCurrencyVND } from "@salon/shared-utils";
import { SAAS_PAYMENT_METHOD_LABELS, SaasPaymentMethod } from "@salon/shared-types";
import { TenantData, TenantInvoice, getInitials, planDaysLeft } from "../types";
import { OwnerAccountCard } from "./OwnerAccountCard";
import { CopyButton, EmptyState, SkeletonBox } from "../../../components/ui/StateViews";

interface TenantDrawerProps {
  selectedTenant: TenantData | null;
  onClose: () => void;
  drawerTab: "general" | "invoices";
  setDrawerTab: (tab: "general" | "invoices") => void;
  tenantInvoices: TenantInvoice[];
  loadingInvoices: boolean;
  getPlanDetails: (planCode: string) => {
    name: string;
    bgColor: string;
    color: string;
    price: number;
  };
  onTriggerImpersonate: (tenant: TenantData) => void;
  onOpenEditModal: (tenant: TenantData) => void;
  onOpenPlanModal: (tenant: TenantData) => void;
  onToggleStatus: (id: string) => void;
  onConfirmDelete: (tenant: TenantData) => void;
}

const INVOICE_BADGE: Record<string, { label: string; cls: string }> = {
  PAID: { label: "Đã thanh toán", cls: "badge-success" },
  PENDING: { label: "Chờ xử lý", cls: "badge-warning" },
  CANCELLED: { label: "Đã từ chối", cls: "badge-danger" },
  OVERDUE: { label: "Quá hạn", cls: "badge-danger" },
};

export const TenantDrawer: React.FC<TenantDrawerProps> = ({
  selectedTenant,
  onClose,
  drawerTab,
  setDrawerTab,
  tenantInvoices,
  loadingInvoices,
  getPlanDetails,
  onTriggerImpersonate,
  onOpenEditModal,
  onOpenPlanModal,
  onToggleStatus,
  onConfirmDelete,
}) => {
  useEffect(() => {
    if (!selectedTenant) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedTenant, onClose]);

  if (!selectedTenant) return null;

  const planInfo = getPlanDetails(selectedTenant.plan);
  const daysLeft = planDaysLeft(selectedTenant);
  const isExpired = selectedTenant.planStatus === "EXPIRED" || (daysLeft !== null && daysLeft <= 0);
  const isExpiringSoon = !isExpired && daysLeft !== null && daysLeft <= 7;

  const statusMeta =
    selectedTenant.status === "ACTIVE"
      ? { label: "Đang hoạt động", cls: "badge-success", dot: "var(--color-success)" }
      : selectedTenant.status === "SUSPENDED"
        ? { label: "Tạm khóa", cls: "badge-danger", dot: "var(--color-danger)" }
        : { label: "Chờ duyệt", cls: "badge-warning", dot: "var(--color-warning)" };

  const shortId = `${selectedTenant.id.slice(0, 8)}…${selectedTenant.id.slice(-4)}`;

  return createPortal(
    <>
      <div className="admin-drawer-backdrop" onClick={onClose} />

      <aside className="admin-drawer-panel" aria-label="Chi tiết salon">
        {/* Header */}
        <div
          style={{
            padding: "16px 20px 14px",
            borderBottom: "1px solid var(--border-color)",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
            flexShrink: 0,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "10px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0 }}>
              <div
                style={{
                  width: "40px",
                  height: "40px",
                  borderRadius: "10px",
                  backgroundColor: "var(--color-primary-light)",
                  border: "1px solid var(--border-focus)",
                  color: "var(--color-primary)",
                  fontWeight: 700,
                  fontSize: "14px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                {getInitials(selectedTenant.name)}
              </div>

              <div style={{ minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <h2
                    style={{
                      fontSize: "16px",
                      fontWeight: 700,
                      color: "var(--text-primary)",
                      margin: 0,
                      lineHeight: 1.3,
                    }}
                  >
                    {selectedTenant.name}
                  </h2>
                  <span
                    className={`badge ${statusMeta.cls}`}
                    style={{ fontSize: "11px", padding: "2px 8px", gap: "5px" }}
                  >
                    <span
                      style={{
                        width: "6px",
                        height: "6px",
                        borderRadius: "50%",
                        backgroundColor: statusMeta.dot,
                      }}
                    />
                    {statusMeta.label}
                  </span>
                </div>
                <div style={{ fontSize: "12px", color: "var(--text-muted)", marginTop: "3px" }}>
                  {selectedTenant.phone} · Tham gia {formatDateVN(selectedTenant.createdAt, false)}
                </div>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "4px", flexShrink: 0 }}>
              <button
                type="button"
                className="admin-icon-btn"
                onClick={() => onOpenEditModal(selectedTenant)}
                title="Chỉnh sửa thông tin salon"
                aria-label="Chỉnh sửa thông tin salon"
              >
                <Edit size={16} />
              </button>
              <button
                type="button"
                className="admin-icon-btn"
                onClick={onClose}
                title="Đóng"
                aria-label="Đóng"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Segmented Tabs */}
          <div className="admin-segmented">
            <button
              type="button"
              className={`admin-segmented-btn ${drawerTab === "general" ? "active" : ""}`}
              onClick={() => setDrawerTab("general")}
            >
              Thông tin chung
            </button>
            <button
              type="button"
              className={`admin-segmented-btn ${drawerTab === "invoices" ? "active" : ""}`}
              onClick={() => setDrawerTab("invoices")}
            >
              <Clock size={13} />
              Lịch sử mua gói
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div
          style={{
            flex: 1,
            overflowY: "auto",
            padding: "16px 20px",
            display: "flex",
            flexDirection: "column",
            gap: "18px",
          }}
        >
          {drawerTab === "general" ? (
            <>
              {/* 3-Column Metric Strip: Plan, Expiry, Branches */}
              <div className="admin-metric-strip">
                <div className="admin-metric-cell">
                  <span style={{ fontSize: "11px", color: "var(--text-muted)" }}>Gói cước</span>
                  <span
                    style={{
                      fontSize: "13px",
                      fontWeight: 700,
                      color: "var(--color-primary)",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {planInfo.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenPlanModal(selectedTenant)}
                    style={{
                      background: "none",
                      border: "none",
                      padding: 0,
                      marginTop: "1px",
                      fontSize: "11.5px",
                      fontWeight: 600,
                      color: "var(--text-secondary)",
                      textDecoration: "underline",
                      cursor: "pointer",
                      alignSelf: "flex-start",
                    }}
                  >
                    Đổi gói
                  </button>
                </div>

                <div className="admin-metric-cell">
                  <span style={{ fontSize: "11px", color: "var(--text-muted)" }}>Hạn gói</span>
                  <span
                    style={{
                      fontSize: "13px",
                      fontWeight: 700,
                      color: isExpired
                        ? "var(--color-danger)"
                        : isExpiringSoon
                          ? "var(--color-warning)"
                          : "var(--text-primary)",
                    }}
                  >
                    {!selectedTenant.planExpiresAt
                      ? "Không thời hạn"
                      : new Date(selectedTenant.planExpiresAt).toLocaleDateString("vi-VN")}
                  </span>
                  {daysLeft !== null && (
                    <span
                      style={{
                        fontSize: "11px",
                        color: isExpired ? "var(--color-danger)" : "var(--text-muted)",
                      }}
                    >
                      {isExpired ? "Đã hết hạn" : `Còn ${daysLeft} ngày`}
                    </span>
                  )}
                </div>

                <div className="admin-metric-cell">
                  <span style={{ fontSize: "11px", color: "var(--text-muted)" }}>Quy mô</span>
                  <span style={{ fontSize: "13px", fontWeight: 700, color: "var(--text-primary)" }}>
                    {selectedTenant.branchesCount} chi nhánh
                  </span>
                </div>
              </div>

              {/* Contact Key-Value List */}
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <span
                  style={{
                    fontSize: "11px",
                    fontWeight: 700,
                    color: "var(--text-secondary)",
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                  }}
                >
                  Thông tin liên hệ
                </span>

                <div className="admin-kv-list">
                  <div className="admin-kv-row">
                    <span className="admin-kv-label">Chủ sở hữu</span>
                    <span className="admin-kv-value">{selectedTenant.owner}</span>
                  </div>

                  <div className="admin-kv-row">
                    <span className="admin-kv-label">Số điện thoại</span>
                    <span className="admin-kv-value">
                      <span>{selectedTenant.phone}</span>
                      <CopyButton value={selectedTenant.phone} variant="ghost" />
                    </span>
                  </div>

                  {selectedTenant.email && (
                    <div className="admin-kv-row">
                      <span className="admin-kv-label">Email</span>
                      <span className="admin-kv-value">
                        <span>{selectedTenant.email}</span>
                        <CopyButton value={selectedTenant.email} variant="ghost" />
                      </span>
                    </div>
                  )}

                  {selectedTenant.address && (
                    <div className="admin-kv-row">
                      <span className="admin-kv-label">Địa chỉ</span>
                      <span className="admin-kv-value">{selectedTenant.address}</span>
                    </div>
                  )}

                  <div className="admin-kv-row">
                    <span className="admin-kv-label">Mã hệ thống</span>
                    <span
                      className="admin-kv-value"
                      style={{ fontFamily: "monospace", fontSize: "12px", color: "var(--text-secondary)" }}
                      title={selectedTenant.id}
                    >
                      <span>{shortId}</span>
                      <CopyButton value={selectedTenant.id} variant="ghost" />
                    </span>
                  </div>
                </div>
              </div>

              {/* Owner Account Section */}
              <OwnerAccountCard tenantId={selectedTenant.id} />
            </>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {loadingInvoices ? (
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  <SkeletonBox height={84} borderRadius={10} />
                  <SkeletonBox height={84} borderRadius={10} />
                  <SkeletonBox height={84} borderRadius={10} />
                </div>
              ) : tenantInvoices.length > 0 ? (
                tenantInvoices.map((inv) => {
                  const statusInfo = INVOICE_BADGE[inv.status] ?? {
                    label: inv.status,
                    cls: "badge-danger",
                  };
                  return (
                    <div
                      key={inv.id}
                      className="card"
                      style={{
                        padding: "12px 14px",
                        display: "flex",
                        flexDirection: "column",
                        gap: "6px",
                        fontSize: "12.5px",
                        borderLeft:
                          inv.status === "PAID"
                            ? "3px solid var(--color-success)"
                            : inv.status === "PENDING"
                              ? "3px solid var(--color-warning)"
                              : "3px solid var(--color-danger)",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ fontWeight: 700, fontFamily: "monospace" }}>{inv.id}</span>
                        <span className={`badge ${statusInfo.cls}`} style={{ fontSize: "11px" }}>
                          {statusInfo.label}
                        </span>
                      </div>

                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ color: "var(--text-secondary)" }}>
                          Gói: <strong style={{ color: "var(--text-primary)" }}>{inv.planName}</strong>
                        </span>
                        <strong style={{ color: "var(--color-primary)" }}>
                          {formatCurrencyVND(inv.amount)}
                        </strong>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          color: "var(--text-muted)",
                          fontSize: "11.5px",
                        }}
                      >
                        <span>Ngày: {formatDateVN(inv.date, false)}</span>
                        <span>
                          {inv.paymentMethod
                            ? (SAAS_PAYMENT_METHOD_LABELS[
                                inv.paymentMethod as SaasPaymentMethod
                              ] ?? inv.paymentMethod)
                            : "Chưa xác định"}
                        </span>
                      </div>
                    </div>
                  );
                })
              ) : (
                <EmptyState
                  icon={<Receipt size={22} />}
                  title="Chưa có lịch sử mua gói"
                  description="Các hóa đơn gia hạn hoặc nâng cấp gói của salon sẽ hiển thị tại đây."
                />
              )}
            </div>
          )}
        </div>

        {/* Single-row Compact Footer */}
        <div
          style={{
            padding: "12px 20px",
            borderTop: "1px solid var(--border-color)",
            backgroundColor: "hsl(210, 40%, 98.5%)",
            display: "flex",
            alignItems: "center",
            gap: "8px",
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onTriggerImpersonate(selectedTenant)}
            style={{ flex: 1, fontWeight: 600, fontSize: "13px" }}
          >
            <Sparkles size={15} />
            Đăng nhập thay chủ salon
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onToggleStatus(selectedTenant.id)}
            title={selectedTenant.status === "ACTIVE" ? "Tạm khóa salon" : "Kích hoạt lại salon"}
            style={{
              padding: "0 12px",
              fontSize: "12.5px",
              color:
                selectedTenant.status === "ACTIVE"
                  ? "var(--color-danger)"
                  : "var(--color-success)",
              borderColor:
                selectedTenant.status === "ACTIVE"
                  ? "hsl(346, 75%, 86%)"
                  : "hsl(142, 60%, 82%)",
            }}
          >
            {selectedTenant.status === "ACTIVE" ? (
              <>
                <Lock size={14} />
                Tạm khóa
              </>
            ) : (
              <>
                <Unlock size={14} />
                Mở khóa
              </>
            )}
          </button>

          <button
            type="button"
            className="btn btn-danger-light"
            onClick={() => onConfirmDelete(selectedTenant)}
            title="Xóa salon"
            aria-label="Xóa salon"
            style={{ width: "36px", padding: 0, flexShrink: 0 }}
          >
            <Trash2 size={15} />
          </button>
        </div>
      </aside>
    </>,
    document.body,
  );
};
