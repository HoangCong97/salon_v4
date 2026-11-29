import React, { useState, useEffect } from "react";
import {
  Check,
  ShieldAlert,
  Award,
  FileText,
  BadgeCheck,
  Clock,
  Eye,
  X,
  Edit,
  Trash2,
  Plus,
  Building2,
  Users,
  Search,
  DollarSign,
  Receipt,
} from "lucide-react";
import { formatCurrencyVND } from "@salon/shared-utils";
import { SAAS_PAYMENT_METHOD_LABELS, SaasPaymentMethod } from "@salon/shared-types";
import { useWebSocket } from "../hooks/useWebSocket";
import { API_BASE, adminFetch } from "../utils/adminAuth";
import { Modal } from "../components/ui/Modal";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { EmptyState, ErrorBanner, SkeletonBox, SkeletonTableRows } from "../components/ui/StateViews";
import { showToast } from "../components/ToastContainer";

interface PricingPlan {
  id: string;
  code: string;
  tenantCount: number;
  name: string;
  price: number;
  features: string[];
  maxBranches: number;
  maxStaff: number;
}

interface BillingInvoice {
  id: string;
  salonName: string;
  planName: string;
  amount: number;
  date: string;
  status: "PAID" | "PENDING" | "OVERDUE" | "CANCELLED";
  paymentMethod: string | null;
}

const INVOICE_STATUS: Record<string, { label: string; badge: string }> = {
  PAID: { label: "Đã đóng tiền", badge: "badge-success" },
  PENDING: { label: "Chờ duyệt", badge: "badge-warning" },
  OVERDUE: { label: "Quá hạn", badge: "badge-danger" },
  CANCELLED: { label: "Đã từ chối", badge: "badge-danger" },
};

const formatPaymentMethod = (method: string | null) =>
  method
    ? (SAAS_PAYMENT_METHOD_LABELS[method as SaasPaymentMethod] ?? method)
    : "Chưa xác định";

const Subscriptions: React.FC = () => {
  const [plans, setPlans] = useState<PricingPlan[]>([]);
  const [invoices, setInvoices] = useState<BillingInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Invoice filters
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<string>("ALL");
  const [invoiceSearch, setInvoiceSearch] = useState<string>("");

  // Modals & ConfirmDialogs
  const [editingPlan, setEditingPlan] = useState<PricingPlan | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [savingPlan, setSavingPlan] = useState(false);
  const [viewingInvoice, setViewingInvoice] = useState<BillingInvoice | null>(null);

  const [deletingPlan, setDeletingPlan] = useState<PricingPlan | null>(null);
  const [deletingPlanLoading, setDeletingPlanLoading] = useState(false);

  const [cancellingInvoice, setCancellingInvoice] = useState<BillingInvoice | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [processingInvoiceId, setProcessingInvoiceId] = useState<string | null>(null);

  const [editForm, setEditForm] = useState<{
    name: string;
    code: string;
    price: number;
    maxBranches: number;
    maxStaff: number;
    features: string[];
  }>({
    name: "",
    code: "",
    price: 0,
    maxBranches: -1,
    maxStaff: -1,
    features: [],
  });

  const [branchSelectValue, setBranchSelectValue] = useState("-1");
  const [staffSelectValue, setStaffSelectValue] = useState("-1");

  const fetchData = async (showLoading = true) => {
    try {
      if (showLoading) setLoading(true);
      setLoadError(null);
      const [plansRes, invoicesRes] = await Promise.all([
        adminFetch(`${API_BASE}/super-admin/plans`),
        adminFetch(`${API_BASE}/super-admin/invoices`),
      ]);
      if (!plansRes.ok || !invoicesRes.ok) {
        throw new Error("Không tải được dữ liệu gói dịch vụ và hóa đơn.");
      }
      const plansData: Array<{
        id: string;
        code: string;
        tenantCount?: number;
        name: string;
        price: number | string;
        maxBranches: number;
        maxStaff: number;
        features: string[];
      }> = await plansRes.json();

      setPlans(
        plansData.map((p) => ({
          id: p.id,
          code: p.code,
          tenantCount: p.tenantCount ?? 0,
          name: p.name,
          price: Number(p.price),
          maxBranches: p.maxBranches,
          maxStaff: p.maxStaff,
          features: p.features,
        })),
      );
      setInvoices(await invoicesRes.json());
    } catch (err: unknown) {
      setLoadError(
        err instanceof Error ? err.message : "Không tải được dữ liệu gói dịch vụ.",
      );
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  useEffect(() => {
    fetchData(true);
  }, []);

  useWebSocket((event) => {
    if (
      event === "tenant.buy-plan" ||
      event === "invoice.approved" ||
      event === "invoice.cancelled" ||
      event === "tenant.plan-changed"
    ) {
      fetchData(false);
    }
  });

  const updateInvoiceLocal = (updated: BillingInvoice) => {
    setInvoices((prev) => prev.map((inv) => (inv.id === updated.id ? { ...inv, ...updated } : inv)));
    setViewingInvoice((prev) => (prev && prev.id === updated.id ? { ...prev, ...updated } : prev));
  };

  const approveInvoice = async (id: string) => {
    if (processingInvoiceId) return;
    setProcessingInvoiceId(id);
    try {
      const res = await adminFetch(`${API_BASE}/super-admin/invoices/${id}/approve`, {
        method: "PUT",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.message || "Không duyệt được hóa đơn", "error");
        fetchData(false);
        return;
      }
      updateInvoiceLocal(data);
      showToast(`Đã duyệt thanh toán hóa đơn ${id}.`, "success");
    } catch {
      showToast("Không kết nối được máy chủ.", "error");
    } finally {
      setProcessingInvoiceId(null);
    }
  };

  const executeCancelInvoice = async () => {
    if (!cancellingInvoice) return;
    const id = cancellingInvoice.id;
    setProcessingInvoiceId(id);
    try {
      const res = await adminFetch(`${API_BASE}/super-admin/invoices/${id}/cancel`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: cancelReason }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.message || "Không từ chối được hóa đơn", "error");
        fetchData(false);
        return;
      }
      updateInvoiceLocal(data);
      setCancellingInvoice(null);
      setCancelReason("");
      showToast(`Đã từ chối hóa đơn ${id}.`, "warning");
    } catch {
      showToast("Không kết nối được máy chủ.", "error");
    } finally {
      setProcessingInvoiceId(null);
    }
  };

  const handleOpenCreate = () => {
    setIsCreating(true);
    setPlanError(null);
    setEditingPlan({
      id: "",
      code: "",
      tenantCount: 0,
      name: "",
      price: 0,
      features: [],
      maxBranches: 1,
      maxStaff: 5,
    });
    setEditForm({ name: "", code: "", price: 0, maxBranches: 1, maxStaff: 5, features: [] });
    setBranchSelectValue("1");
    setStaffSelectValue("5");
  };

  const executeDeletePlan = async () => {
    if (!deletingPlan) return;
    setDeletingPlanLoading(true);
    try {
      const res = await adminFetch(`${API_BASE}/super-admin/plans/${deletingPlan.id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.message || "Không xóa được gói", "error");
        return;
      }
      setPlans((prev) => prev.filter((p) => p.id !== deletingPlan.id));
      showToast(`Đã xóa gói "${deletingPlan.name}".`, "success");
      setDeletingPlan(null);
    } catch {
      showToast("Không kết nối được máy chủ.", "error");
    } finally {
      setDeletingPlanLoading(false);
    }
  };

  const handleOpenEdit = (plan: PricingPlan) => {
    setIsCreating(false);
    setPlanError(null);
    setEditingPlan(plan);
    setEditForm({
      name: plan.name,
      code: plan.code,
      price: plan.price,
      maxBranches: plan.maxBranches,
      maxStaff: plan.maxStaff,
      features: [...plan.features],
    });

    const presetsBranches = [1, 2, 3, 5, 10];
    setBranchSelectValue(
      plan.maxBranches === -1
        ? "-1"
        : presetsBranches.includes(plan.maxBranches)
          ? String(plan.maxBranches)
          : "custom",
    );

    const presetsStaff = [5, 10, 20, 50, 100];
    setStaffSelectValue(
      plan.maxStaff === -1
        ? "-1"
        : presetsStaff.includes(plan.maxStaff)
          ? String(plan.maxStaff)
          : "custom",
    );
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlan) return;
    setPlanError(null);
    setSavingPlan(true);
    try {
      const payload = {
        name: editForm.name,
        price: editForm.price,
        maxBranches: editForm.maxBranches,
        maxStaff: editForm.maxStaff,
        features: editForm.features,
        ...(isCreating ? { code: editForm.code } : {}),
      };
      const res = await adminFetch(
        isCreating
          ? `${API_BASE}/super-admin/plans`
          : `${API_BASE}/super-admin/plans/${editingPlan.id}`,
        {
          method: isCreating ? "POST" : "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setPlanError(data?.message || "Không lưu được gói");
        return;
      }
      await fetchData(false);
      showToast(
        isCreating ? `Đã tạo gói "${editForm.name}".` : `Đã cập nhật gói "${editForm.name}".`,
        "success",
      );
      setEditingPlan(null);
    } catch {
      setPlanError("Không kết nối được máy chủ");
    } finally {
      setSavingPlan(false);
    }
  };

  // Summary metrics
  const pendingInvoices = invoices.filter((i) => i.status === "PENDING");
  const pendingTotalAmount = pendingInvoices.reduce((s, i) => s + Number(i.amount || 0), 0);
  const paidTotalAmount = invoices
    .filter((i) => i.status === "PAID")
    .reduce((s, i) => s + Number(i.amount || 0), 0);

  const filteredInvoices = invoices.filter((inv) => {
    const matchesStatus = invoiceStatusFilter === "ALL" || inv.status === invoiceStatusFilter;
    const q = invoiceSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      inv.id.toLowerCase().includes(q) ||
      inv.salonName.toLowerCase().includes(q) ||
      inv.planName.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  return (
    <>
      <div className="animate-fade-in" style={{ display: "flex", flexDirection: "column", gap: "22px" }}>
        {loadError && <ErrorBanner message={loadError} onRetry={() => fetchData(true)} />}

        {/* Summary KPI Strip */}
        <div className="admin-kpi-grid">
          <div className="admin-kpi-card" style={{ borderLeft: "4px solid var(--color-primary)" }}>
            <div
              style={{
                padding: "12px",
                borderRadius: "12px",
                backgroundColor: "var(--color-primary-light)",
                color: "var(--color-primary)",
              }}
            >
              <Award size={22} />
            </div>
            <div>
              <div style={{ fontSize: "12px", color: "var(--text-secondary)", fontWeight: 500 }}>
                Số gói dịch vụ đang mở
              </div>
              <div style={{ fontSize: "20px", fontWeight: 700, color: "var(--text-primary)" }}>
                {plans.length} gói
              </div>
            </div>
          </div>

          <div
            className="admin-kpi-card clickable"
            style={{ borderLeft: "4px solid var(--color-warning)" }}
            onClick={() => setInvoiceStatusFilter("PENDING")}
          >
            <div
              style={{
                padding: "12px",
                borderRadius: "12px",
                backgroundColor: "var(--color-warning-light)",
                color: "var(--color-warning)",
              }}
            >
              <Clock size={22} />
            </div>
            <div>
              <div style={{ fontSize: "12px", color: "var(--text-secondary)", fontWeight: 500 }}>
                Hóa đơn chờ duyệt
              </div>
              <div style={{ fontSize: "20px", fontWeight: 700, color: "var(--text-primary)" }}>
                {pendingInvoices.length} hóa đơn
              </div>
              <div style={{ fontSize: "11.5px", color: "var(--text-muted)" }}>
                Tổng {formatCurrencyVND(pendingTotalAmount)}
              </div>
            </div>
          </div>

          <div className="admin-kpi-card" style={{ borderLeft: "4px solid var(--color-success)" }}>
            <div
              style={{
                padding: "12px",
                borderRadius: "12px",
                backgroundColor: "var(--color-success-light)",
                color: "var(--color-success)",
              }}
            >
              <DollarSign size={22} />
            </div>
            <div>
              <div style={{ fontSize: "12px", color: "var(--text-secondary)", fontWeight: 500 }}>
                Tổng đã thu (hóa đơn PAID)
              </div>
              <div style={{ fontSize: "20px", fontWeight: 700, color: "var(--text-primary)" }}>
                {formatCurrencyVND(paidTotalAmount)}
              </div>
            </div>
          </div>
        </div>

        {/* 1. Plans Configuration */}
        <div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "10px",
              marginBottom: "14px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <Award size={20} color="var(--color-primary)" />
              <h3 className="card-title" style={{ margin: 0 }}>
                Cấu Hình Gói Dịch Vụ (Quotas)
              </h3>
            </div>
            <button type="button" className="btn btn-primary" onClick={handleOpenCreate}>
              <Plus size={16} />
              Thêm gói mới
            </button>
          </div>

          {loading ? (
            <div className="admin-grid-plans">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="card" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                  <SkeletonBox width="50%" height={20} />
                  <SkeletonBox width="70%" height={30} />
                  <SkeletonBox width="100%" height={68} borderRadius={8} />
                  <SkeletonBox width="100%" height={80} />
                </div>
              ))}
            </div>
          ) : plans.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={<Award size={22} />}
                title="Chưa có gói dịch vụ nào"
                description="Tạo gói dịch vụ đầu tiên để các salon có thể đăng ký và gia hạn."
                action={
                  <button type="button" className="btn btn-primary" onClick={handleOpenCreate}>
                    <Plus size={15} /> Thêm gói mới
                  </button>
                }
              />
            </div>
          ) : (
            <div className="admin-grid-plans">
              {plans.map((plan) => {
                const isFeatured = plan.code.toUpperCase() === "PREMIUM";
                return (
                  <div
                    key={plan.id}
                    className="card"
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      borderTop: isFeatured
                        ? "4px solid var(--color-primary)"
                        : "1px solid var(--border-color)",
                      position: "relative",
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        gap: "8px",
                      }}
                    >
                      <div>
                        <h4
                          style={{
                            fontSize: "16.5px",
                            fontWeight: 700,
                            color: "var(--text-primary)",
                            margin: 0,
                          }}
                        >
                          {plan.name}
                        </h4>
                        <div style={{ fontSize: "12px", color: "var(--text-muted)", marginTop: "4px" }}>
                          Mã: <b style={{ fontFamily: "monospace" }}>{plan.code}</b> ·{" "}
                          {plan.tenantCount} salon đang dùng
                        </div>
                      </div>
                      {isFeatured && (
                        <span className="badge badge-primary" style={{ fontSize: "11px", fontWeight: 700 }}>
                          Phổ biến
                        </span>
                      )}
                    </div>

                    <div
                      style={{
                        display: "flex",
                        alignItems: "baseline",
                        gap: "4px",
                        margin: "14px 0 16px",
                      }}
                    >
                      <span
                        style={{
                          fontSize: "26px",
                          fontWeight: 800,
                          color: "var(--text-primary)",
                        }}
                      >
                        {plan.price === 0
                          ? "Miễn phí"
                          : formatCurrencyVND(plan.price).replace("đ", "")}
                      </span>
                      {plan.price > 0 && (
                        <span style={{ fontSize: "12.5px", color: "var(--text-muted)" }}>
                          đ / tháng
                        </span>
                      )}
                    </div>

                    <div
                      style={{
                        backgroundColor: "var(--bg-app)",
                        padding: "12px",
                        borderRadius: "var(--radius-sm)",
                        border: "1px solid var(--admin-border-subtle)",
                        fontSize: "13px",
                        marginBottom: "16px",
                        display: "flex",
                        flexDirection: "column",
                        gap: "8px",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <Building2 size={14} color="var(--color-primary)" />
                        <span>
                          Chi nhánh tối đa:{" "}
                          <strong>
                            {plan.maxBranches === -1
                              ? "Không giới hạn"
                              : `${plan.maxBranches} chi nhánh`}
                          </strong>
                        </span>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <Users size={14} color="var(--color-primary)" />
                        <span>
                          Nhân sự tối đa:{" "}
                          <strong>
                            {plan.maxStaff === -1
                              ? "Không giới hạn"
                              : `${plan.maxStaff} nhân viên`}
                          </strong>
                        </span>
                      </div>
                    </div>

                    <ul
                      style={{
                        listStyle: "none",
                        display: "flex",
                        flexDirection: "column",
                        gap: "8px",
                        flex: 1,
                        marginBottom: "18px",
                      }}
                    >
                      {plan.features.map((feat, i) => (
                        <li
                          key={i}
                          style={{
                            display: "flex",
                            alignItems: "flex-start",
                            gap: "8px",
                            fontSize: "13px",
                            color: "var(--text-secondary)",
                          }}
                        >
                          <Check
                            size={15}
                            color="var(--color-success)"
                            style={{ flexShrink: 0, marginTop: "3px" }}
                          />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>

                    <div style={{ display: "flex", gap: "8px" }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => handleOpenEdit(plan)}
                        style={{ flex: 1 }}
                      >
                        <Edit size={14} />
                        Chỉnh sửa
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger-light"
                        onClick={() => setDeletingPlan(plan)}
                        disabled={plan.tenantCount > 0}
                        title={
                          plan.tenantCount > 0
                            ? "Còn salon đang dùng gói này, hãy chuyển salon sang gói khác trước"
                            : "Xóa gói"
                        }
                        style={{ padding: "0 12px" }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 2. Billing / Invoices Management */}
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "12px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <FileText size={20} color="var(--color-primary)" />
              <h3 className="card-title" style={{ margin: 0 }}>
                Hóa Đơn Thu Phí Gói Cước
              </h3>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px" }}>
              <div className="admin-pill-tabs">
                {[
                  { key: "ALL", label: `Tất cả (${invoices.length})` },
                  { key: "PENDING", label: `Chờ duyệt (${pendingInvoices.length})` },
                  { key: "PAID", label: "Đã đóng tiền" },
                  { key: "CANCELLED", label: "Đã từ chối" },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    className={`admin-pill-tab ${invoiceStatusFilter === tab.key ? "active" : ""}`}
                    onClick={() => setInvoiceStatusFilter(tab.key)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div style={{ position: "relative", width: "220px" }}>
                <Search
                  size={14}
                  style={{
                    position: "absolute",
                    left: "10px",
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: "var(--text-muted)",
                    pointerEvents: "none",
                  }}
                />
                <input
                  type="text"
                  className="form-input"
                  placeholder="Tìm mã hóa đơn, salon..."
                  value={invoiceSearch}
                  onChange={(e) => setInvoiceSearch(e.target.value)}
                  style={{ paddingLeft: "32px", fontSize: "13px" }}
                />
              </div>
            </div>
          </div>

          <div className="admin-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Mã Hóa Đơn</th>
                  <th>Salon Đăng Ký</th>
                  <th>Gói Cước</th>
                  <th>Số Tiền</th>
                  <th>Cổng Thanh Toán</th>
                  <th>Ngày Tạo</th>
                  <th>Trạng Thái</th>
                  <th style={{ textAlign: "right" }}>Thao Tác</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <SkeletonTableRows rows={4} cols={8} />
                ) : filteredInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ padding: 0 }}>
                      <EmptyState
                        icon={<Receipt size={22} />}
                        title="Không có hóa đơn phù hợp"
                        description="Thử chọn bộ lọc trạng thái khác hoặc xóa từ khóa tìm kiếm."
                      />
                    </td>
                  </tr>
                ) : (
                  filteredInvoices.map((inv) => {
                    const busy = processingInvoiceId === inv.id;
                    return (
                      <tr key={inv.id}>
                        <td style={{ fontWeight: 600, fontFamily: "monospace" }}>{inv.id}</td>
                        <td>
                          <div style={{ fontWeight: 600, color: "var(--text-primary)" }}>
                            {inv.salonName}
                          </div>
                        </td>
                        <td>{inv.planName}</td>
                        <td style={{ fontWeight: 700, color: "var(--text-primary)" }}>
                          {formatCurrencyVND(inv.amount)}
                        </td>
                        <td style={{ fontSize: "12.5px", color: "var(--text-secondary)" }}>
                          {formatPaymentMethod(inv.paymentMethod)}
                        </td>
                        <td>{new Date(inv.date).toLocaleDateString("vi-VN")}</td>
                        <td>
                          <span
                            className={`badge ${INVOICE_STATUS[inv.status]?.badge ?? "badge-danger"}`}
                            style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}
                          >
                            {inv.status === "PAID" ? (
                              <BadgeCheck size={12} />
                            ) : inv.status === "PENDING" ? (
                              <Clock size={12} />
                            ) : (
                              <ShieldAlert size={12} />
                            )}
                            {INVOICE_STATUS[inv.status]?.label ?? inv.status}
                          </span>
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <div style={{ display: "inline-flex", justifyContent: "flex-end", gap: "6px" }}>
                            {inv.status === "PENDING" && (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-primary"
                                  disabled={busy}
                                  style={{ height: "30px", padding: "0 10px", fontSize: "12px" }}
                                  onClick={() => approveInvoice(inv.id)}
                                >
                                  {busy ? "Đang duyệt..." : "Duyệt"}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger-light"
                                  disabled={busy}
                                  style={{ height: "30px", padding: "0 10px", fontSize: "12px" }}
                                  onClick={() => {
                                    setCancelReason("");
                                    setCancellingInvoice(inv);
                                  }}
                                >
                                  Từ chối
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              className="admin-row-action"
                              title="Xem chi tiết hóa đơn"
                              onClick={() => setViewingInvoice(inv)}
                            >
                              <Eye size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Modal: Create / Edit Pricing Plan */}
      <Modal
        open={Boolean(editingPlan)}
        onClose={() => !savingPlan && setEditingPlan(null)}
        title={isCreating ? "Thêm gói dịch vụ mới" : `Cấu hình gói: ${editingPlan?.name}`}
        icon={<Award size={18} />}
        size="md"
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setEditingPlan(null)}
              disabled={savingPlan}
            >
              Hủy bỏ
            </button>
            <button type="submit" form="plan-form" className="btn btn-primary" disabled={savingPlan}>
              {savingPlan ? "Đang lưu…" : isCreating ? "Tạo gói" : "Lưu thay đổi"}
            </button>
          </>
        }
      >
        <form
          id="plan-form"
          onSubmit={handleSavePlan}
          style={{ display: "flex", flexDirection: "column", gap: "14px" }}
        >
          <div className={isCreating ? "admin-form-grid-2" : undefined}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Tên gói</label>
              <input
                type="text"
                className="form-input"
                value={editForm.name}
                placeholder="Ví dụ: Gói Pro"
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                required
              />
            </div>

            {isCreating && (
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Mã gói (viết hoa, không đổi)</label>
                <input
                  type="text"
                  className="form-input"
                  value={editForm.code}
                  placeholder="Ví dụ: PRO"
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      code: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ""),
                    })
                  }
                  required
                />
              </div>
            )}
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Giá thuê mỗi tháng (VNĐ)</label>
            <input
              type="number"
              className="form-input"
              min="0"
              value={editForm.price}
              onChange={(e) =>
                setEditForm({ ...editForm, price: parseInt(e.target.value) || 0 })
              }
              required
            />
          </div>

          <div className="admin-form-grid-2">
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Giới hạn chi nhánh</label>
              <select
                className="form-input"
                value={branchSelectValue}
                onChange={(e) => {
                  const val = e.target.value;
                  setBranchSelectValue(val);
                  if (val === "custom") {
                    setEditForm((prev) => ({
                      ...prev,
                      maxBranches: prev.maxBranches > 0 ? prev.maxBranches : 1,
                    }));
                  } else {
                    setEditForm((prev) => ({ ...prev, maxBranches: parseInt(val) }));
                  }
                }}
              >
                <option value="-1">Không giới hạn</option>
                <option value="1">1 chi nhánh</option>
                <option value="2">2 chi nhánh</option>
                <option value="3">3 chi nhánh</option>
                <option value="5">5 chi nhánh</option>
                <option value="10">10 chi nhánh</option>
                <option value="custom">Nhập số lượng khác...</option>
              </select>
              {branchSelectValue === "custom" && (
                <input
                  type="number"
                  className="form-input"
                  style={{ marginTop: "8px" }}
                  min="1"
                  value={editForm.maxBranches}
                  onChange={(e) =>
                    setEditForm((prev) => ({
                      ...prev,
                      maxBranches: Math.max(1, parseInt(e.target.value) || 1),
                    }))
                  }
                  placeholder="Nhập số chi nhánh"
                  required
                />
              )}
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Giới hạn nhân sự</label>
              <select
                className="form-input"
                value={staffSelectValue}
                onChange={(e) => {
                  const val = e.target.value;
                  setStaffSelectValue(val);
                  if (val === "custom") {
                    setEditForm((prev) => ({
                      ...prev,
                      maxStaff: prev.maxStaff > 0 ? prev.maxStaff : 5,
                    }));
                  } else {
                    setEditForm((prev) => ({ ...prev, maxStaff: parseInt(val) }));
                  }
                }}
              >
                <option value="-1">Không giới hạn</option>
                <option value="5">5 nhân viên</option>
                <option value="10">10 nhân viên</option>
                <option value="20">20 nhân viên</option>
                <option value="50">50 nhân viên</option>
                <option value="100">100 nhân viên</option>
                <option value="custom">Nhập số lượng khác...</option>
              </select>
              {staffSelectValue === "custom" && (
                <input
                  type="number"
                  className="form-input"
                  style={{ marginTop: "8px" }}
                  min="1"
                  value={editForm.maxStaff}
                  onChange={(e) =>
                    setEditForm((prev) => ({
                      ...prev,
                      maxStaff: Math.max(1, parseInt(e.target.value) || 1),
                    }))
                  }
                  placeholder="Nhập số nhân viên"
                  required
                />
              )}
            </div>
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "8px",
              }}
            >
              <label className="form-label" style={{ margin: 0 }}>
                Các dòng lợi ích / tính năng
              </label>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ height: "28px", padding: "0 10px", fontSize: "12px" }}
                onClick={() =>
                  setEditForm((prev) => ({ ...prev, features: [...prev.features, ""] }))
                }
              >
                + Thêm dòng
              </button>
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "8px",
                maxHeight: "170px",
                overflowY: "auto",
              }}
            >
              {editForm.features.map((feature, index) => (
                <div key={index} style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                  <input
                    type="text"
                    className="form-input"
                    value={feature}
                    placeholder={`Dòng lợi ích thứ ${index + 1}`}
                    onChange={(e) => {
                      const next = [...editForm.features];
                      next[index] = e.target.value;
                      setEditForm((prev) => ({ ...prev, features: next }));
                    }}
                    required
                  />
                  <button
                    type="button"
                    className="admin-row-action danger"
                    onClick={() => {
                      const next = editForm.features.filter((_, i) => i !== index);
                      setEditForm((prev) => ({ ...prev, features: next }));
                    }}
                    aria-label="Xóa dòng"
                  >
                    <X size={15} />
                  </button>
                </div>
              ))}
              {editForm.features.length === 0 && (
                <div
                  style={{
                    fontSize: "12px",
                    color: "var(--text-muted)",
                    textAlign: "center",
                    padding: "10px 0",
                  }}
                >
                  Chưa có dòng lợi ích nào. Nhấn "+ Thêm dòng" để bắt đầu.
                </div>
              )}
            </div>
          </div>

          {planError && <div className="admin-alert danger">{planError}</div>}
        </form>
      </Modal>

      {/* Modal: View Invoice Receipt */}
      <Modal
        open={Boolean(viewingInvoice)}
        onClose={() => setViewingInvoice(null)}
        title="Chi Tiết Hóa Đơn Điện Tử"
        subtitle={viewingInvoice?.id}
        icon={<FileText size={18} />}
        size="sm"
        footer={
          viewingInvoice && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setViewingInvoice(null)}
              >
                Đóng
              </button>
              {viewingInvoice.status === "PENDING" && (
                <>
                  <button
                    type="button"
                    className="btn btn-danger-light"
                    disabled={processingInvoiceId === viewingInvoice.id}
                    onClick={() => {
                      setCancelReason("");
                      setCancellingInvoice(viewingInvoice);
                    }}
                  >
                    Từ chối
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={processingInvoiceId === viewingInvoice.id}
                    onClick={() => approveInvoice(viewingInvoice.id)}
                  >
                    {processingInvoiceId === viewingInvoice.id ? "Đang duyệt..." : "Phê duyệt"}
                  </button>
                </>
              )}
            </>
          )
        }
      >
        {viewingInvoice && (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px", fontSize: "13px" }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "var(--text-secondary)" }}>Số hóa đơn:</span>
              <strong style={{ fontFamily: "monospace" }}>{viewingInvoice.id}</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "var(--text-secondary)" }}>Salon sử dụng:</span>
              <strong>{viewingInvoice.salonName}</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "var(--text-secondary)" }}>Gói đăng ký:</span>
              <span>{viewingInvoice.planName}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "var(--text-secondary)" }}>Ngày xuất:</span>
              <span>{new Date(viewingInvoice.date).toLocaleString("vi-VN")}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "var(--text-secondary)" }}>Cổng thanh toán:</span>
              <span>{formatPaymentMethod(viewingInvoice.paymentMethod)}</span>
            </div>
            <div style={{ height: "1px", backgroundColor: "var(--border-color)", margin: "4px 0" }} />
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "15px" }}>
              <strong>Tổng thanh toán:</strong>
              <strong style={{ color: "var(--color-primary)", fontSize: "16px" }}>
                {formatCurrencyVND(viewingInvoice.amount)}
              </strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ color: "var(--text-secondary)" }}>Trạng thái:</span>
              <span className={`badge ${INVOICE_STATUS[viewingInvoice.status]?.badge ?? "badge-danger"}`}>
                {INVOICE_STATUS[viewingInvoice.status]?.label ?? viewingInvoice.status}
              </span>
            </div>
          </div>
        )}
      </Modal>

      {/* Confirm Delete Plan */}
      <ConfirmDialog
        open={Boolean(deletingPlan)}
        onClose={() => setDeletingPlan(null)}
        onConfirm={executeDeletePlan}
        title="Xác nhận xóa gói dịch vụ"
        variant="danger"
        confirmLabel="Xóa gói"
        loading={deletingPlanLoading}
        description={
          deletingPlan && (
            <>
              Xóa gói <strong>"{deletingPlan.name}"</strong>? Các salon sẽ không thể chọn mua gói
              này nữa.
            </>
          )
        }
      />

      {/* Confirm Cancel Invoice with reason prompt */}
      <ConfirmDialog
        open={Boolean(cancellingInvoice)}
        onClose={() => setCancellingInvoice(null)}
        onConfirm={executeCancelInvoice}
        title="Từ chối hóa đơn"
        variant="danger"
        confirmLabel="Xác nhận từ chối"
        loading={Boolean(processingInvoiceId)}
        description={
          cancellingInvoice && (
            <>
              Bạn muốn từ chối hóa đơn <strong>{cancellingInvoice.id}</strong> của salon{" "}
              <strong>{cancellingInvoice.salonName}</strong>? Salon sẽ nhận được thông báo.
            </>
          )
        }
        promptLabel="Lý do từ chối (tùy chọn)"
        promptPlaceholder="Ví dụ: Chưa nhận được chuyển khoản..."
        promptValue={cancelReason}
        onPromptChange={setCancelReason}
      />
    </>
  );
};

export default Subscriptions;
