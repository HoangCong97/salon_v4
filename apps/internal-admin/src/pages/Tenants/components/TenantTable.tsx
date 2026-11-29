import React from "react";
import {
  Eye,
  Edit,
  Sparkles,
  Lock,
  Unlock,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Store,
} from "lucide-react";
import { formatDateVN } from "@salon/shared-utils";
import { TenantData, planDaysLeft, getInitials } from "../types";
import { EmptyState, SkeletonTableRows } from "../../../components/ui/StateViews";

interface TenantTableProps {
  loading: boolean;
  paginatedTenants: TenantData[];
  currentPage: number;
  setCurrentPage: (val: number | ((prev: number) => number)) => void;
  pageSize: number;
  setPageSize: (val: number) => void;
  totalPages: number;
  filteredTenantsLength: number;
  hasActiveFilter: boolean;
  togglingId: string | null;
  getPlanDetails: (planCode: string) => {
    name: string;
    bgColor: string;
    color: string;
    price: number;
  };
  onSelectTenant: (tenant: TenantData) => void;
  onOpenEditModal: (tenant: TenantData) => void;
  onTriggerImpersonate: (tenant: TenantData) => void;
  onToggleStatus: (id: string) => void;
  onConfirmDelete: (tenant: TenantData) => void;
  onResetFilters: () => void;
  onOpenAddModal: () => void;
}

/** Tạo danh sách số trang gọn gàng kèm dấu "..." khi nhiều trang */
function getPageNumbers(current: number, total: number): (number | "...")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages: (number | "...")[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) pages.push("...");
  for (let i = start; i <= end; i++) pages.push(i);
  if (end < total - 1) pages.push("...");
  pages.push(total);
  return pages;
}

export const TenantTable: React.FC<TenantTableProps> = ({
  loading,
  paginatedTenants,
  currentPage,
  setCurrentPage,
  pageSize,
  setPageSize,
  totalPages,
  filteredTenantsLength,
  hasActiveFilter,
  togglingId,
  getPlanDetails,
  onSelectTenant,
  onOpenEditModal,
  onTriggerImpersonate,
  onToggleStatus,
  onConfirmDelete,
  onResetFilters,
  onOpenAddModal,
}) => {
  const pageNumbers = getPageNumbers(currentPage, totalPages);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      <div className="admin-table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Salon</th>
              <th>Chủ Sở Hữu</th>
              <th>Liên Hệ</th>
              <th>Gói Cước & Hạn</th>
              <th style={{ textAlign: "center", width: "96px" }}>Chi Nhánh</th>
              <th>Ngày Đăng Ký</th>
              <th>Trạng Thái</th>
              <th style={{ textAlign: "right", width: "196px" }}>Thao Tác</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <SkeletonTableRows rows={6} cols={8} />
            ) : paginatedTenants.length > 0 ? (
              paginatedTenants.map((tenant) => {
                const planInfo = getPlanDetails(tenant.plan);
                const days = planDaysLeft(tenant);
                const expired = days !== null && days <= 0;
                const isToggling = togglingId === tenant.id;

                return (
                  <tr
                    key={tenant.id}
                    style={{ cursor: "pointer" }}
                    onClick={() => onSelectTenant(tenant)}
                  >
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: "11px" }}>
                        <div
                          style={{
                            width: "36px",
                            height: "36px",
                            borderRadius: "10px",
                            backgroundColor: "var(--color-primary-light)",
                            color: "var(--color-primary)",
                            fontWeight: 700,
                            fontSize: "13.5px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                          }}
                        >
                          {getInitials(tenant.name)}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, color: "var(--text-primary)" }}>
                            {tenant.name}
                          </div>
                          <div
                            style={{
                              fontSize: "11.5px",
                              color: "var(--text-muted)",
                              maxWidth: "240px",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                            title={tenant.address || tenant.id}
                          >
                            {tenant.address || `ID: ${tenant.id.substring(0, 8)}…`}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td style={{ fontWeight: 500 }}>{tenant.owner}</td>

                    <td>
                      <div style={{ fontSize: "13px", fontWeight: 600 }}>{tenant.phone}</div>
                      {tenant.email && (
                        <div style={{ fontSize: "11.5px", color: "var(--text-muted)" }}>
                          {tenant.email}
                        </div>
                      )}
                    </td>

                    <td>
                      <span
                        className="badge"
                        style={{
                          backgroundColor: planInfo.bgColor,
                          color: planInfo.color,
                          fontWeight: 600,
                        }}
                      >
                        {planInfo.name}
                      </span>
                      {days === null ? (
                        <div style={{ fontSize: "11px", color: "var(--text-muted)", marginTop: "4px" }}>
                          Không thời hạn
                        </div>
                      ) : (
                        <div
                          style={{
                            fontSize: "11px",
                            marginTop: "4px",
                            fontWeight: expired || days <= 7 ? 600 : 400,
                            color: expired
                              ? "var(--color-danger)"
                              : days <= 7
                                ? "var(--color-warning)"
                                : "var(--text-muted)",
                          }}
                        >
                          {expired
                            ? `Hết hạn ${new Date(tenant.planExpiresAt!).toLocaleDateString("vi-VN")}`
                            : `Hạn: ${new Date(tenant.planExpiresAt!).toLocaleDateString("vi-VN")} (${days} ngày)`}
                        </div>
                      )}
                    </td>

                    <td style={{ textAlign: "center", fontWeight: 700, color: "var(--color-primary)" }}>
                      {tenant.branchesCount}
                    </td>

                    <td style={{ fontSize: "13px" }}>{formatDateVN(tenant.createdAt, false)}</td>

                    <td>
                      <span
                        className={`badge ${
                          tenant.status === "ACTIVE"
                            ? "badge-success"
                            : tenant.status === "SUSPENDED"
                              ? "badge-danger"
                              : "badge-warning"
                        }`}
                      >
                        {tenant.status === "ACTIVE"
                          ? "Hoạt động"
                          : tenant.status === "SUSPENDED"
                            ? "Đang khóa"
                            : "Chờ kích hoạt"}
                      </span>
                    </td>

                    <td style={{ textAlign: "right" }} onClick={(e) => e.stopPropagation()}>
                      <div style={{ display: "inline-flex", justifyContent: "flex-end", gap: "5px" }}>
                        <button
                          type="button"
                          className="admin-row-action"
                          title="Xem chi tiết"
                          onClick={() => onSelectTenant(tenant)}
                        >
                          <Eye size={14} />
                        </button>

                        <button
                          type="button"
                          className="admin-row-action primary"
                          title="Chỉnh sửa thông tin"
                          onClick={() => onOpenEditModal(tenant)}
                        >
                          <Edit size={14} />
                        </button>

                        <button
                          type="button"
                          className="admin-row-action primary primary-tint"
                          title="Đăng nhập thay chủ salon"
                          onClick={() => onTriggerImpersonate(tenant)}
                        >
                          <Sparkles size={14} />
                        </button>

                        <button
                          type="button"
                          disabled={isToggling}
                          className={`admin-row-action ${
                            tenant.status === "ACTIVE"
                              ? "danger danger-tint"
                              : "success success-tint"
                          }`}
                          title={tenant.status === "ACTIVE" ? "Tạm khóa salon" : "Mở khóa salon"}
                          onClick={() => onToggleStatus(tenant.id)}
                        >
                          {tenant.status === "ACTIVE" ? <Lock size={14} /> : <Unlock size={14} />}
                        </button>

                        <button
                          type="button"
                          className="admin-row-action danger danger-tint"
                          title="Xóa salon"
                          onClick={() => onConfirmDelete(tenant)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={8} style={{ padding: 0 }}>
                  <EmptyState
                    icon={<Store size={22} />}
                    title={
                      hasActiveFilter
                        ? "Không tìm thấy salon phù hợp"
                        : "Chưa có salon nào trên hệ thống"
                    }
                    description={
                      hasActiveFilter
                        ? "Thử thay đổi từ khóa hoặc xóa bớt bộ lọc hiện tại."
                        : "Nhấn Đăng ký Salon mới để khởi tạo cửa hàng đầu tiên."
                    }
                    action={
                      hasActiveFilter ? (
                        <button type="button" className="btn btn-secondary" onClick={onResetFilters}>
                          Xóa bộ lọc
                        </button>
                      ) : (
                        <button type="button" className="btn btn-primary" onClick={onOpenAddModal}>
                          Đăng Ký Salon Mới
                        </button>
                      )
                    }
                  />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
          padding: "2px 4px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
            flexWrap: "wrap",
            fontSize: "13px",
            color: "var(--text-secondary)",
          }}
        >
          <span>
            Hiển thị{" "}
            <strong>
              {filteredTenantsLength > 0 ? (currentPage - 1) * pageSize + 1 : 0}
            </strong>{" "}
            –{" "}
            <strong>{Math.min(currentPage * pageSize, filteredTenantsLength)}</strong> trong{" "}
            <strong>{filteredTenantsLength}</strong> salon
          </span>
          <span style={{ color: "var(--border-color)" }}>|</span>
          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <span>Mỗi trang:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="form-input"
              style={{ width: "72px", height: "32px", padding: "0 8px", fontSize: "13px" }}
            >
              <option value={5}>5</option>
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
            </select>
          </div>
        </div>

        {totalPages > 1 && (
          <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ height: "32px", padding: "0 10px", minWidth: "32px" }}
              disabled={currentPage === 1}
              onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
              aria-label="Trang trước"
            >
              <ChevronLeft size={15} />
            </button>

            {pageNumbers.map((item, idx) =>
              item === "..." ? (
                <span
                  key={`dots-${idx}`}
                  style={{ padding: "0 6px", color: "var(--text-muted)", fontSize: "13px" }}
                >
                  …
                </span>
              ) : (
                <button
                  key={item}
                  type="button"
                  className={`btn ${currentPage === item ? "btn-primary" : "btn-secondary"}`}
                  style={{
                    height: "32px",
                    padding: "0 11px",
                    fontSize: "13px",
                    fontWeight: 600,
                    minWidth: "32px",
                  }}
                  onClick={() => setCurrentPage(item)}
                >
                  {item}
                </button>
              ),
            )}

            <button
              type="button"
              className="btn btn-secondary"
              style={{ height: "32px", padding: "0 10px", minWidth: "32px" }}
              disabled={currentPage === totalPages}
              onClick={() => setCurrentPage((prev) => Math.min(prev + 1, totalPages))}
              aria-label="Trang sau"
            >
              <ChevronRight size={15} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
