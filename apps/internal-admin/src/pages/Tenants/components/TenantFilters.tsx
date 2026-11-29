import React from "react";
import { Search, Plus, X, RotateCcw } from "lucide-react";
import { PlanData } from "../types";

interface TenantFiltersProps {
  searchQuery: string;
  setSearchQuery: (val: string) => void;
  filterPlan: string;
  setFilterPlan: (val: string) => void;
  filterStatus: string;
  setFilterStatus: (val: string) => void;
  filterExpiry: string;
  setFilterExpiry: (val: string) => void;
  plans: PlanData[];
  onOpenAddModal: () => void;
  onResetFilters: () => void;
}

export const TenantFilters: React.FC<TenantFiltersProps> = ({
  searchQuery,
  setSearchQuery,
  filterPlan,
  setFilterPlan,
  filterStatus,
  setFilterStatus,
  filterExpiry,
  setFilterExpiry,
  plans,
  onOpenAddModal,
  onResetFilters,
}) => {
  const hasActiveFilter = Boolean(
    searchQuery || filterPlan !== "ALL" || filterStatus !== "ALL" || filterExpiry !== "ALL",
  );

  return (
    <div className="admin-filter-bar">
      <div className="admin-filter-controls">
        <div className="admin-search-box">
          <Search
            size={15}
            style={{
              position: "absolute",
              left: "12px",
              top: "50%",
              transform: "translateY(-50%)",
              color: "var(--text-muted)",
              pointerEvents: "none",
            }}
          />
          <input
            type="text"
            placeholder="Tìm theo tên Salon, tên chủ, SĐT hoặc ID..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="form-input"
            style={{ paddingLeft: "35px", paddingRight: searchQuery ? "32px" : "12px", fontSize: "13px" }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Xóa từ khóa"
              style={{
                position: "absolute",
                right: "8px",
                top: "50%",
                transform: "translateY(-50%)",
                background: "none",
                border: "none",
                color: "var(--text-muted)",
                cursor: "pointer",
                display: "flex",
                padding: "2px",
              }}
            >
              <X size={14} />
            </button>
          )}
        </div>

        <select
          value={filterPlan}
          onChange={(e) => setFilterPlan(e.target.value)}
          className="form-input"
          style={{ width: "160px", fontSize: "13px" }}
        >
          <option value="ALL">Mọi gói cước</option>
          <option value="FREE">Gói dùng thử</option>
          {plans.map((p) => (
            <option key={p.id} value={p.code}>
              {p.name}
            </option>
          ))}
        </select>

        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="form-input"
          style={{ width: "155px", fontSize: "13px" }}
        >
          <option value="ALL">Mọi trạng thái</option>
          <option value="ACTIVE">Hoạt động</option>
          <option value="SUSPENDED">Đang khóa</option>
          <option value="PENDING">Chờ kích hoạt</option>
        </select>

        <select
          value={filterExpiry}
          onChange={(e) => setFilterExpiry(e.target.value)}
          className="form-input"
          style={{ width: "175px", fontSize: "13px" }}
        >
          <option value="ALL">Mọi hạn gói</option>
          <option value="EXPIRING">Sắp hết hạn (≤ 7 ngày)</option>
          <option value="EXPIRED">Đã hết hạn</option>
        </select>

        {hasActiveFilter && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onResetFilters}
            style={{ padding: "0 12px", fontSize: "13px" }}
          >
            <RotateCcw size={13} />
            Xóa bộ lọc
          </button>
        )}
      </div>

      <button type="button" className="btn btn-primary" onClick={onOpenAddModal}>
        <Plus size={16} />
        Đăng Ký Salon Mới
      </button>
    </div>
  );
};
