import React, { useState, useEffect } from "react";
import { TenantData, PlanData, TenantInvoice, CreatedCredentials, planDaysLeft } from "./types";
import { TenantKPIs } from "./components/TenantKPIs";
import { TenantFilters } from "./components/TenantFilters";
import { TenantTable } from "./components/TenantTable";
import { TenantDrawer } from "./components/TenantDrawer";
import { TenantModals } from "./components/TenantModals";
import { API_BASE, adminFetch } from "../../utils/adminAuth";
import { useWebSocket } from "../../hooks/useWebSocket";
import { showToast } from "../../components/ToastContainer";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog";
import { ErrorBanner } from "../../components/ui/StateViews";

const Tenants: React.FC<{ externalSearch?: { term: string; at: number } | null }> = ({
  externalSearch,
}) => {
  const [tenants, setTenants] = useState<TenantData[]>([]);
  const [plans, setPlans] = useState<PlanData[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedTenant, setSelectedTenant] = useState<TenantData | null>(null);
  const [drawerTab, setDrawerTab] = useState<"general" | "invoices">("general");
  const [tenantInvoices, setTenantInvoices] = useState<TenantInvoice[]>([]);
  const [loadingInvoices, setLoadingInvoices] = useState(false);

  const [filterPlan, setFilterPlan] = useState<string>("ALL");
  const [filterStatus, setFilterStatus] = useState<string>("ALL");
  const [filterExpiry, setFilterExpiry] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>(externalSearch?.term ?? "");

  useEffect(() => {
    if (externalSearch) setSearchQuery(externalSearch.term);
  }, [externalSearch?.at]);

  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);

  // Modals & action states
  const [showAddModal, setShowAddModal] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [createdCredentials, setCreatedCredentials] = useState<CreatedCredentials | null>(null);

  const [showEditModal, setShowEditModal] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);

  const [showPlanModal, setShowPlanModal] = useState(false);
  const [updatingPlan, setUpdatingPlan] = useState(false);

  const [showDeleteConfirmModal, setShowDeleteConfirmModal] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [impersonateTarget, setImpersonateTarget] = useState<TenantData | null>(null);
  const [impersonating, setImpersonating] = useState(false);

  const [newSalon, setNewSalon] = useState({
    name: "",
    owner: "",
    phone: "",
    email: "",
    plan: "FREE",
    address: "",
    password: "",
    confirmPassword: "",
  });

  const [editingTenant, setEditingTenant] = useState<TenantData | null>(null);
  const [editForm, setEditForm] = useState({
    name: "",
    owner: "",
    phone: "",
    email: "",
    address: "",
  });

  const [tempPlan, setTempPlan] = useState<string>("FREE");
  const [tenantToDelete, setTenantToDelete] = useState<TenantData | null>(null);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, filterPlan, filterStatus, filterExpiry, pageSize]);

  const fetchData = async () => {
    try {
      setLoading(true);
      setLoadError(null);
      const [plansRes, tenantsRes] = await Promise.all([
        adminFetch(`${API_BASE}/super-admin/plans`),
        adminFetch(`${API_BASE}/super-admin/tenants`),
      ]);

      if (plansRes.ok) {
        setPlans(await plansRes.json());
      }
      if (!tenantsRes.ok) {
        const err = await tenantsRes.json().catch(() => null);
        throw new Error(err?.message || `HTTP ${tenantsRes.status}`);
      }
      setTenants(await tenantsRes.json());
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : "Không tải được danh sách Salon.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  useWebSocket((event, data) => {
    if (event !== "tenant.status-updated" || !data?.id) return;
    setTenants((prev) =>
      prev.map((t) => (t.id === data.id ? { ...t, status: data.status } : t)),
    );
    setSelectedTenant((prev) =>
      prev && prev.id === data.id ? { ...prev, status: data.status } : prev,
    );
  });

  const fetchTenantInvoices = async (tenantId: string) => {
    try {
      setLoadingInvoices(true);
      const res = await adminFetch(`${API_BASE}/super-admin/tenants/${tenantId}/invoices`);
      if (res.ok) setTenantInvoices(await res.json());
    } catch {
      showToast("Không tải được lịch sử hóa đơn của salon.", "error");
    } finally {
      setLoadingInvoices(false);
    }
  };

  useEffect(() => {
    if (selectedTenant) {
      if (drawerTab === "invoices") fetchTenantInvoices(selectedTenant.id);
    } else {
      setDrawerTab("general");
      setTenantInvoices([]);
    }
  }, [selectedTenant, drawerTab]);

  const getPlanDetails = (planCode: string) => {
    const code = (planCode || "FREE").toUpperCase();
    const plan = plans.find((p) => p.code.toUpperCase() === code);

    if (code === "FREE") {
      return {
        name: "Dùng thử (Free)",
        bgColor: "hsl(210, 20%, 92%)",
        color: "hsl(215, 25%, 35%)",
        price: 0,
      };
    }
    if (code === "PREMIUM") {
      return {
        name: plan ? plan.name : "Premium",
        bgColor: "var(--color-primary-light)",
        color: "var(--color-primary)",
        price: plan ? Number(plan.price) : 0,
      };
    }
    if (code === "PLUS") {
      return {
        name: plan ? plan.name : "Plus",
        bgColor: "var(--color-info-light)",
        color: "var(--color-info)",
        price: plan ? Number(plan.price) : 0,
      };
    }
    if (code === "BASIC") {
      return {
        name: plan ? plan.name : "Basic",
        bgColor: "var(--color-warning-light)",
        color: "var(--color-warning)",
        price: plan ? Number(plan.price) : 0,
      };
    }

    return {
      name: plan ? plan.name : planCode,
      bgColor: "var(--border-color)",
      color: "var(--text-secondary)",
      price: plan ? Number(plan.price) : 0,
    };
  };

  const toggleTenantStatus = async (id: string) => {
    const tenant = tenants.find((t) => t.id === id);
    if (!tenant || togglingId) return;
    const newStatus = tenant.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    setTogglingId(id);
    try {
      const res = await adminFetch(`${API_BASE}/super-admin/tenants/${id}/status`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      const updated = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(updated?.message || "Không đổi được trạng thái salon", "error");
        return;
      }
      setTenants((prev) => prev.map((t) => (t.id === id ? updated : t)));
      if (selectedTenant && selectedTenant.id === id) setSelectedTenant(updated);
      showToast(
        newStatus === "ACTIVE"
          ? `Đã kích hoạt lại salon "${tenant.name}".`
          : `Đã tạm khóa salon "${tenant.name}".`,
        newStatus === "ACTIVE" ? "success" : "warning",
      );
    } catch {
      showToast("Không kết nối được máy chủ.", "error");
    } finally {
      setTogglingId(null);
    }
  };

  const handleCreateSalon = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);
    if (!newSalon.name.trim() || !newSalon.owner.trim() || !newSalon.phone.trim()) {
      setAddError("Vui lòng nhập tên salon, tên chủ sở hữu và số điện thoại.");
      return;
    }
    if (newSalon.password.length < 6) {
      setAddError("Mật khẩu của chủ salon phải có ít nhất 6 ký tự.");
      return;
    }
    if (newSalon.password !== newSalon.confirmPassword) {
      setAddError("Mật khẩu nhập lại không khớp.");
      return;
    }

    setCreating(true);
    try {
      const submittedPassword = newSalon.password;
      const res = await adminFetch(`${API_BASE}/super-admin/tenants`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newSalon.name,
          owner: newSalon.owner,
          phone: newSalon.phone,
          email: newSalon.email,
          plan: newSalon.plan,
          address: newSalon.address,
          password: submittedPassword,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setAddError(data?.message || "Lỗi khi thêm Salon mới.");
        return;
      }
      setTenants((prev) => [data, ...prev]);
      setShowAddModal(false);
      setNewSalon({
        name: "",
        owner: "",
        phone: "",
        email: "",
        plan: "FREE",
        address: "",
        password: "",
        confirmPassword: "",
      });
      setCreatedCredentials({
        salonName: data.name,
        phone: data.phone,
        ownerLoginId: data.ownerLoginId,
        password: submittedPassword,
      });
    } catch {
      setAddError("Không kết nối được máy chủ.");
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (tenant: TenantData) => {
    setEditError(null);
    setEditingTenant(tenant);
    setEditForm({
      name: tenant.name,
      owner: tenant.owner,
      phone: tenant.phone,
      email: tenant.email,
      address: tenant.address,
    });
    setShowEditModal(true);
  };

  const handleUpdateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTenant) return;
    setEditError(null);
    setUpdating(true);
    try {
      const res = await adminFetch(`${API_BASE}/super-admin/tenants/${editingTenant.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editForm),
      });
      const updated = await res.json().catch(() => null);
      if (!res.ok) {
        setEditError(updated?.message || "Lỗi khi cập nhật thông tin Salon.");
        return;
      }
      setTenants((prev) => prev.map((t) => (t.id === editingTenant.id ? updated : t)));
      if (selectedTenant && selectedTenant.id === editingTenant.id) {
        setSelectedTenant(updated);
      }
      setShowEditModal(false);
      setEditingTenant(null);
      if (updated.phoneChanged) {
        showToast(
          `Đã đổi SĐT salon thành ${updated.phone}. Chủ salon và nhân viên dùng SĐT mới ở ô "Cửa hàng" khi đăng nhập.`,
          "warning",
        );
      } else {
        showToast(`Đã cập nhật thông tin salon "${updated.name}".`, "success");
      }
    } catch {
      setEditError("Không kết nối được máy chủ.");
    } finally {
      setUpdating(false);
    }
  };

  const handleUpdatePlan = async () => {
    if (!selectedTenant) return;
    setUpdatingPlan(true);
    try {
      const res = await adminFetch(`${API_BASE}/super-admin/tenants/${selectedTenant.id}/plan`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planCode: tempPlan.toUpperCase() }),
      });
      const updated = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(updated?.message || "Không đổi được gói", "error");
        return;
      }
      setTenants((prev) => prev.map((t) => (t.id === selectedTenant.id ? updated : t)));
      setSelectedTenant(updated);
      setShowPlanModal(false);
      showToast(`Đã đổi gói salon "${updated.name}" sang ${updated.plan}.`, "success");
    } catch {
      showToast("Không kết nối được máy chủ.", "error");
    } finally {
      setUpdatingPlan(false);
    }
  };

  const confirmDeleteTenant = (tenant: TenantData) => {
    setTenantToDelete(tenant);
    setShowDeleteConfirmModal(true);
  };

  const handleDeleteTenant = async () => {
    if (!tenantToDelete) return;
    setDeleting(true);
    try {
      const res = await adminFetch(`${API_BASE}/super-admin/tenants/${tenantToDelete.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        const deletedName = tenantToDelete.name;
        setTenants((prev) => prev.filter((t) => t.id !== tenantToDelete.id));
        if (selectedTenant && selectedTenant.id === tenantToDelete.id) {
          setSelectedTenant(null);
        }
        setShowDeleteConfirmModal(false);
        setTenantToDelete(null);
        showToast(`Đã xóa salon "${deletedName}".`, "success");
      } else {
        const err = await res.json().catch(() => null);
        showToast(err?.message || "Không thể xóa Salon.", "error");
      }
    } catch {
      showToast("Không kết nối được máy chủ.", "error");
    } finally {
      setDeleting(false);
    }
  };

  const executeImpersonate = async () => {
    if (!impersonateTarget) return;
    const tenant = impersonateTarget;
    setImpersonating(true);
    const win = window.open("about:blank", "_blank");
    try {
      const res = await adminFetch(`${API_BASE}/super-admin/tenants/${tenant.id}/impersonate`, {
        method: "POST",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        win?.close();
        showToast(data?.message || "Không đăng nhập thay được", "error");
        return;
      }
      const url = new URL(import.meta.env.VITE_TENANT_PORTAL_URL || "http://localhost:3002");
      url.searchParams.set("impersonate", data.code);
      if (win) {
        win.opener = null;
        win.location.href = url.toString();
      } else {
        window.location.assign(url.toString());
      }
      setImpersonateTarget(null);
    } catch {
      win?.close();
      showToast("Không kết nối được máy chủ.", "error");
    } finally {
      setImpersonating(false);
    }
  };

  const resetFilters = () => {
    setSearchQuery("");
    setFilterPlan("ALL");
    setFilterStatus("ALL");
    setFilterExpiry("ALL");
  };

  const hasActiveFilter = Boolean(
    searchQuery || filterPlan !== "ALL" || filterStatus !== "ALL" || filterExpiry !== "ALL",
  );

  const filteredTenants = tenants.filter((t) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      t.name.toLowerCase().includes(q) ||
      t.owner.toLowerCase().includes(q) ||
      t.phone.includes(searchQuery) ||
      t.id.toLowerCase().includes(q);

    const matchesPlan =
      filterPlan === "ALL" || t.plan.toUpperCase() === filterPlan.toUpperCase();
    const matchesStatus = filterStatus === "ALL" || t.status === filterStatus;
    const days = planDaysLeft(t);
    const matchesExpiry =
      filterExpiry === "ALL" ||
      (filterExpiry === "EXPIRED" && days !== null && days <= 0) ||
      (filterExpiry === "EXPIRING" && days !== null && days > 0 && days <= 7);

    return matchesSearch && matchesPlan && matchesStatus && matchesExpiry;
  });

  const totalTenantsCount = tenants.length;
  const activeTenantsCount = tenants.filter((t) => t.status === "ACTIVE").length;
  const suspendedTenantsCount = tenants.filter((t) => t.status === "SUSPENDED").length;

  const mrr = tenants
    .filter((t) => t.status === "ACTIVE" && t.planStatus !== "EXPIRED")
    .reduce((sum, t) => sum + getPlanDetails(t.plan).price, 0);

  const totalRecords = filteredTenants.length;
  const totalPages = Math.ceil(totalRecords / pageSize) || 1;
  const paginatedTenants = filteredTenants.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );

  return (
    <div className="animate-fade-in" style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      {loadError && <ErrorBanner message={loadError} onRetry={fetchData} />}

      <TenantKPIs
        mrr={mrr}
        totalTenantsCount={totalTenantsCount}
        activeTenantsCount={activeTenantsCount}
        suspendedTenantsCount={suspendedTenantsCount}
        activeStatusFilter={filterStatus}
        onSelectStatusFilter={setFilterStatus}
      />

      <TenantFilters
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        filterPlan={filterPlan}
        setFilterPlan={setFilterPlan}
        filterStatus={filterStatus}
        setFilterStatus={setFilterStatus}
        filterExpiry={filterExpiry}
        setFilterExpiry={setFilterExpiry}
        plans={plans}
        onOpenAddModal={() => {
          setAddError(null);
          setShowAddModal(true);
        }}
        onResetFilters={resetFilters}
      />

      <TenantTable
        loading={loading}
        paginatedTenants={paginatedTenants}
        currentPage={currentPage}
        setCurrentPage={setCurrentPage}
        pageSize={pageSize}
        setPageSize={setPageSize}
        totalPages={totalPages}
        filteredTenantsLength={totalRecords}
        hasActiveFilter={hasActiveFilter}
        togglingId={togglingId}
        getPlanDetails={getPlanDetails}
        onSelectTenant={setSelectedTenant}
        onOpenEditModal={openEditModal}
        onTriggerImpersonate={setImpersonateTarget}
        onToggleStatus={toggleTenantStatus}
        onConfirmDelete={confirmDeleteTenant}
        onResetFilters={resetFilters}
        onOpenAddModal={() => {
          setAddError(null);
          setShowAddModal(true);
        }}
      />

      <TenantDrawer
        selectedTenant={selectedTenant}
        onClose={() => setSelectedTenant(null)}
        drawerTab={drawerTab}
        setDrawerTab={setDrawerTab}
        tenantInvoices={tenantInvoices}
        loadingInvoices={loadingInvoices}
        getPlanDetails={getPlanDetails}
        onTriggerImpersonate={setImpersonateTarget}
        onOpenEditModal={(t) => {
          setSelectedTenant(null);
          openEditModal(t);
        }}
        onOpenPlanModal={(t) => {
          setTempPlan(t.plan);
          setShowPlanModal(true);
        }}
        onToggleStatus={toggleTenantStatus}
        onConfirmDelete={(t) => {
          setSelectedTenant(null);
          confirmDeleteTenant(t);
        }}
      />

      <TenantModals
        showAddModal={showAddModal}
        setShowAddModal={setShowAddModal}
        newSalon={newSalon}
        setNewSalon={setNewSalon}
        plans={plans}
        addError={addError}
        creating={creating}
        handleCreateSalon={handleCreateSalon}
        showEditModal={showEditModal}
        setShowEditModal={setShowEditModal}
        editingTenant={editingTenant}
        editForm={editForm}
        setEditForm={setEditForm}
        editError={editError}
        updating={updating}
        handleUpdateTenant={handleUpdateTenant}
        showPlanModal={showPlanModal}
        setShowPlanModal={setShowPlanModal}
        selectedTenant={selectedTenant}
        tempPlan={tempPlan}
        setTempPlan={setTempPlan}
        getPlanDetails={getPlanDetails}
        updatingPlan={updatingPlan}
        handleUpdatePlan={handleUpdatePlan}
        showDeleteConfirmModal={showDeleteConfirmModal}
        setShowDeleteConfirmModal={setShowDeleteConfirmModal}
        tenantToDelete={tenantToDelete}
        deleting={deleting}
        handleDeleteTenant={handleDeleteTenant}
        createdCredentials={createdCredentials}
        onCloseCredentials={() => setCreatedCredentials(null)}
      />

      <ConfirmDialog
        open={Boolean(impersonateTarget)}
        onClose={() => setImpersonateTarget(null)}
        onConfirm={executeImpersonate}
        title="Đăng nhập thay chủ salon"
        variant="warning"
        confirmLabel="Mở phiên đăng nhập"
        loading={impersonating}
        description={
          impersonateTarget && (
            <>
              Bạn sắp mở Tenant Portal dưới quyền chủ salon{" "}
              <strong>"{impersonateTarget.name}"</strong>. Phiên có hiệu lực trong{" "}
              <strong>30 phút</strong> và được ghi nhận vào Nhật ký hệ thống.
            </>
          )
        }
      />
    </div>
  );
};

export default Tenants;
