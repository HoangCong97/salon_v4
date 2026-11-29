import React, { useState, useEffect } from "react";
import { formatCurrencyVND } from "@salon/shared-utils";

import { TenantData, PlanData, planDaysLeft } from "./types";
import { TenantKPIs } from "./components/TenantKPIs";
import { TenantFilters } from "./components/TenantFilters";
import { TenantTable } from "./components/TenantTable";
import { TenantDrawer } from "./components/TenantDrawer";
import { TenantModals } from "./components/TenantModals";
import { API_BASE, adminFetch } from "../../utils/adminAuth";
import { useWebSocket } from "../../hooks/useWebSocket";

const Tenants: React.FC<{ externalSearch?: { term: string; at: number } | null }> = ({
  externalSearch,
}) => {
  // Database States
  const [tenants, setTenants] = useState<TenantData[]>([]);
  const [plans, setPlans] = useState<PlanData[]>([]);
  const [loading, setLoading] = useState(true);

  // Selected Tenant details for Drawer
  const [selectedTenant, setSelectedTenant] = useState<TenantData | null>(null);
  const [drawerTab, setDrawerTab] = useState<"general" | "invoices">("general");
  const [tenantInvoices, setTenantInvoices] = useState<any[]>([]);
  const [loadingInvoices, setLoadingInvoices] = useState(false);

  // Filters State
  const [filterPlan, setFilterPlan] = useState<string>("ALL");
  const [filterStatus, setFilterStatus] = useState<string>("ALL");
  const [filterExpiry, setFilterExpiry] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>(externalSearch?.term ?? "");

  // Tìm từ ô "Tìm nhanh" trên Topbar
  useEffect(() => {
    if (externalSearch) setSearchQuery(externalSearch.term);
  }, [externalSearch?.at]);

  // Pagination State
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);

  // Modals visibility toggles
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showPlanModal, setShowPlanModal] = useState(false);
  const [showDeleteConfirmModal, setShowDeleteConfirmModal] = useState(false);


  // Form State for creating a new Salon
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

  // Form State for editing an existing Salon
  const [editingTenant, setEditingTenant] = useState<TenantData | null>(null);
  const [editForm, setEditForm] = useState({
    name: "",
    owner: "",
    phone: "",
    email: "",
    address: "",
  });

  // Form State for plan updating
  const [tempPlan, setTempPlan] = useState<string>("FREE");

  // Tenant marked for deletion
  const [tenantToDelete, setTenantToDelete] = useState<TenantData | null>(null);

  // Reset page number on filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, filterPlan, filterStatus, filterExpiry, pageSize]);

  const fetchData = async () => {
    try {
      setLoading(true);
      // Fetch plans first
      const plansRes = await adminFetch(
        `${API_BASE}/super-admin/plans`,
      );
      let loadedPlans: PlanData[] = [];
      if (plansRes.ok) {
        loadedPlans = await plansRes.json();
        setPlans(loadedPlans);
      }

      // Fetch tenants
      const tenantsRes = await adminFetch(
        `${API_BASE}/super-admin/tenants`,
      );
      if (tenantsRes.ok) {
        const tenantsData = await tenantsRes.json();
        setTenants(tenantsData);
      }
    } catch (error) {
      console.error("Failed to fetch administration data:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Trạng thái salon đổi từ nơi khác (vd. duyệt hóa đơn tự kích hoạt lại salon) → cập nhật tại chỗ
  useWebSocket((event, data) => {
    if (event !== "tenant.status-updated" || !data?.id) return;
    setTenants((prev) =>
      prev.map((t) => (t.id === data.id ? { ...t, status: data.status } : t)),
    );
    setSelectedTenant((prev) =>
      prev && prev.id === data.id ? { ...prev, status: data.status } : prev,
    );
  });

  // Fetch invoices for the selected tenant when Tab shifts to invoices
  const fetchTenantInvoices = async (tenantId: string) => {
    try {
      setLoadingInvoices(true);
      const res = await adminFetch(
        `${API_BASE}/super-admin/tenants/${tenantId}/invoices`,
      );
      if (res.ok) {
        const data = await res.json();
        setTenantInvoices(data);
      }
    } catch (error) {
      console.error("Failed to fetch tenant invoices:", error);
    } finally {
      setLoadingInvoices(false);
    }
  };

  useEffect(() => {
    if (selectedTenant) {
      if (drawerTab === "invoices") {
        fetchTenantInvoices(selectedTenant.id);
      }
    } else {
      setDrawerTab("general");
      setTenantInvoices([]);
    }
  }, [selectedTenant, drawerTab]);

  // Map plan code to a beautiful badge and title
  const getPlanDetails = (planCode: string) => {
    const code = (planCode || "FREE").toUpperCase();
    const plan = plans.find((p) => p.code.toUpperCase() === code);

    if (code === "FREE") {
      return {
        name: "Dùng thử (Free)",
        bgColor: "hsl(210, 20%, 90%)",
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
    if (!tenant) return;
    const newStatus = tenant.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    try {
      const res = await adminFetch(
        `${API_BASE}/super-admin/tenants/${id}/status`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: newStatus }),
        },
      );
      const updated = await res.json().catch(() => null);
      if (!res.ok) {
        alert(updated?.message || "Không đổi được trạng thái salon");
        return;
      }
      setTenants((prev) => prev.map((t) => (t.id === id ? updated : t)));
      if (selectedTenant && selectedTenant.id === id) setSelectedTenant(updated);
    } catch (error) {
      console.error("Failed to toggle tenant status:", error);
    }
  };

  const handleCreateSalon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSalon.name || !newSalon.owner || !newSalon.phone) {
      alert("Vui lòng nhập tên salon, tên chủ sở hữu và số điện thoại!");
      return;
    }
    if (newSalon.password.length < 6) {
      alert("Mật khẩu của chủ salon phải có ít nhất 6 ký tự!");
      return;
    }
    if (newSalon.password !== newSalon.confirmPassword) {
      alert("Mật khẩu nhập lại không khớp!");
      return;
    }

    try {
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
          password: newSalon.password,
        }),
      });
      if (res.ok) {
        const created = await res.json();
        setTenants((prev) => [created, ...prev]);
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
        alert(
          `Đã tạo salon "${created.name}".\n\nThông tin đăng nhập của chủ salon:\n• Cửa hàng: ${created.phone}\n• ID đăng nhập: ${created.ownerLoginId}\n• Mật khẩu: mật khẩu bạn vừa nhập`,
        );
      } else {
        const err = await res.json().catch(() => null);
        alert(err?.message || "Lỗi khi thêm Salon mới!");
      }
    } catch (error) {
      console.error("Failed to create tenant:", error);
    }
  };

  const openEditModal = (tenant: TenantData) => {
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

    try {
      const res = await adminFetch(
        `${API_BASE}/super-admin/tenants/${editingTenant.id}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: editForm.name,
            owner: editForm.owner,
            phone: editForm.phone,
            email: editForm.email,
            address: editForm.address,
          }),
        },
      );

      const updated = await res.json().catch(() => null);
      if (!res.ok) {
        alert(updated?.message || "Lỗi khi cập nhật thông tin Salon!");
        return;
      }
      setTenants((prev) =>
        prev.map((t) => (t.id === editingTenant.id ? updated : t)),
      );
      if (selectedTenant && selectedTenant.id === editingTenant.id) {
        setSelectedTenant(updated);
      }
      setShowEditModal(false);
      setEditingTenant(null);
      if (updated.phoneChanged) {
        alert(
          `Đã đổi SĐT salon thành ${updated.phone}.\n\nChủ salon và nhân viên cần nhập SĐT mới ở ô "Cửa hàng" khi đăng nhập. ID đăng nhập và mật khẩu giữ nguyên.`,
        );
      }
    } catch (error) {
      console.error("Failed to update tenant:", error);
    }
  };

  const handleUpdatePlan = async () => {
    if (!selectedTenant) return;
    try {
      const res = await adminFetch(
        `${API_BASE}/super-admin/tenants/${selectedTenant.id}/plan`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ planCode: tempPlan.toUpperCase() }),
        },
      );
      const updated = await res.json().catch(() => null);
      if (!res.ok) {
        alert(updated?.message || "Không đổi được gói");
        return;
      }
      setTenants((prev) =>
        prev.map((t) => (t.id === selectedTenant.id ? updated : t)),
      );
      setSelectedTenant(updated);
      setShowPlanModal(false);
    } catch (error) {
      console.error("Failed to update tenant plan:", error);
    }
  };

  const confirmDeleteTenant = (tenant: TenantData) => {
    setTenantToDelete(tenant);
    setShowDeleteConfirmModal(true);
  };

  const handleDeleteTenant = async () => {
    if (!tenantToDelete) return;
    try {
      const res = await adminFetch(
        `${API_BASE}/super-admin/tenants/${tenantToDelete.id}`,
        {
          method: "DELETE",
        },
      );
      if (res.ok) {
        setTenants((prev) => prev.filter((t) => t.id !== tenantToDelete.id));
        if (selectedTenant && selectedTenant.id === tenantToDelete.id) {
          setSelectedTenant(null);
        }
        setShowDeleteConfirmModal(false);
        setTenantToDelete(null);
      } else {
        const err = await res.json().catch(() => null);
        alert(err?.message || "Không thể xóa Salon!");
      }
    } catch (error) {
      console.error("Failed to delete tenant:", error);
    }
  };

  // Đăng nhập thay chủ salon: xin mã dùng một lần (60 giây) rồi mở tenant-portal với mã đó
  const triggerImpersonate = async (tenant: TenantData) => {
    if (
      !window.confirm(
        `Đăng nhập thay chủ salon "${tenant.name}"?

Phiên kéo dài 30 phút với đầy đủ quyền của chủ salon và được ghi vào Nhật ký hệ thống.`,
      )
    ) {
      return;
    }
    // Mở tab ngay trong sự kiện click để không bị trình duyệt chặn popup
    const win = window.open("about:blank", "_blank");
    try {
      const res = await adminFetch(`${API_BASE}/super-admin/tenants/${tenant.id}/impersonate`, {
        method: "POST",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        win?.close();
        alert(data?.message || "Không đăng nhập thay được");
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
    } catch (error) {
      win?.close();
      alert("Không kết nối được máy chủ");
    }
  };

  // Filter salons logic
  const filteredTenants = tenants.filter((t) => {
    const matchesSearch =
      t.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.owner.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.phone.includes(searchQuery) ||
      t.id.toLowerCase().includes(searchQuery.toLowerCase());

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

  // Dynamic calculations for KPI stats cards
  const totalTenantsCount = tenants.length;
  const activeTenantsCount = tenants.filter(
    (t) => t.status === "ACTIVE",
  ).length;
  const suspendedTenantsCount = tenants.filter(
    (t) => t.status === "SUSPENDED",
  ).length;

  const mrr = tenants
    .filter((t) => t.status === "ACTIVE" && t.planStatus !== "EXPIRED")
    .reduce((sum, t) => sum + getPlanDetails(t.plan).price, 0);

  // Pagination logic
  const totalRecords = filteredTenants.length;
  const totalPages = Math.ceil(totalRecords / pageSize) || 1;
  const paginatedTenants = filteredTenants.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );

  return (
    <div
      className="animate-fade-in"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "24px",
        height: "100%",
      }}
    >
      {/* KPIs Section */}
      <TenantKPIs
        mrr={mrr}
        totalTenantsCount={totalTenantsCount}
        activeTenantsCount={activeTenantsCount}
        suspendedTenantsCount={suspendedTenantsCount}
      />

      {/* Filter and search action bar */}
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
        onOpenAddModal={() => setShowAddModal(true)}
      />

      {/* Main Table view */}
      <TenantTable
        loading={loading}
        paginatedTenants={paginatedTenants}
        currentPage={currentPage}
        setCurrentPage={setCurrentPage}
        pageSize={pageSize}
        setPageSize={setPageSize}
        totalPages={totalPages}
        filteredTenantsLength={totalRecords}
        getPlanDetails={getPlanDetails}
        onSelectTenant={setSelectedTenant}
        onOpenEditModal={openEditModal}
        onTriggerImpersonate={triggerImpersonate}
        onToggleStatus={toggleTenantStatus}
        onConfirmDelete={confirmDeleteTenant}
      />

      {/* Detail Drawer overlay with React Portal */}
      <TenantDrawer
        selectedTenant={selectedTenant}
        onClose={() => setSelectedTenant(null)}
        drawerTab={drawerTab}
        setDrawerTab={setDrawerTab}
        tenantInvoices={tenantInvoices}
        loadingInvoices={loadingInvoices}
        getPlanDetails={getPlanDetails}
        onTriggerImpersonate={triggerImpersonate}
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

      {/* All Modals */}
      <TenantModals
        showAddModal={showAddModal}
        setShowAddModal={setShowAddModal}
        newSalon={newSalon}
        setNewSalon={setNewSalon}
        plans={plans}
        handleCreateSalon={handleCreateSalon}
        showEditModal={showEditModal}
        setShowEditModal={setShowEditModal}
        editingTenant={editingTenant}
        editForm={editForm}
        setEditForm={setEditForm}
        handleUpdateTenant={handleUpdateTenant}
        showPlanModal={showPlanModal}
        setShowPlanModal={setShowPlanModal}
        selectedTenant={selectedTenant}
        tempPlan={tempPlan}
        setTempPlan={setTempPlan}
        getPlanDetails={getPlanDetails}
        handleUpdatePlan={handleUpdatePlan}
        showDeleteConfirmModal={showDeleteConfirmModal}
        setShowDeleteConfirmModal={setShowDeleteConfirmModal}
        tenantToDelete={tenantToDelete}
        handleDeleteTenant={handleDeleteTenant}
      />

      {/* Embedded Animations Styles */}
      <style>{`
        @keyframes pulse {
          0% { box-shadow: 0 0 0 0 rgba(59, 130, 246, 0.4); transform: scale(1); }
          70% { box-shadow: 0 0 0 15px rgba(59, 130, 246, 0); transform: scale(1.05); }
          100% { box-shadow: 0 0 0 0 rgba(59, 130, 246, 0); transform: scale(1); }
        }
        @keyframes secureScale {
          from { transform: scale(0.6); opacity: 0; }
          to { transform: scale(1); opacity: 1; }
        }
        @keyframes secureSpin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
};

export default Tenants;
