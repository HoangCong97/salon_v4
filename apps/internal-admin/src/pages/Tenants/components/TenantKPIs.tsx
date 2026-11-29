import React from "react";
import { DollarSign, Users, Activity, Lock } from "lucide-react";
import { formatCurrencyVND } from "@salon/shared-utils";

interface TenantKPIsProps {
  mrr: number;
  totalTenantsCount: number;
  activeTenantsCount: number;
  suspendedTenantsCount: number;
  activeStatusFilter: string;
  onSelectStatusFilter: (status: string) => void;
}

export const TenantKPIs: React.FC<TenantKPIsProps> = ({
  mrr,
  totalTenantsCount,
  activeTenantsCount,
  suspendedTenantsCount,
  activeStatusFilter,
  onSelectStatusFilter,
}) => {
  return (
    <div className="admin-kpi-grid">
      {/* MRR Card */}
      <div className="admin-kpi-card" style={{ borderLeft: "4px solid var(--color-primary)" }}>
        <div
          style={{
            padding: "12px",
            borderRadius: "12px",
            backgroundColor: "var(--color-primary-light)",
            color: "var(--color-primary)",
            flexShrink: 0,
          }}
        >
          <DollarSign size={23} />
        </div>
        <div>
          <div style={{ fontSize: "12px", color: "var(--text-secondary)", fontWeight: 500 }}>
            Doanh Thu Phí Dịch Vụ (MRR)
          </div>
          <div style={{ fontSize: "20px", fontWeight: 700, color: "var(--text-primary)", marginTop: "2px" }}>
            {formatCurrencyVND(mrr)}
          </div>
        </div>
      </div>

      {/* Total Salon Card */}
      <div
        className={`admin-kpi-card clickable ${activeStatusFilter === "ALL" ? "active-filter" : ""}`}
        style={{ borderLeft: "4px solid var(--color-success)" }}
        onClick={() => onSelectStatusFilter("ALL")}
        title="Nhấn để xem tất cả salon"
      >
        <div
          style={{
            padding: "12px",
            borderRadius: "12px",
            backgroundColor: "var(--color-success-light)",
            color: "var(--color-success)",
            flexShrink: 0,
          }}
        >
          <Users size={23} />
        </div>
        <div>
          <div style={{ fontSize: "12px", color: "var(--text-secondary)", fontWeight: 500 }}>
            Tổng Số Salon
          </div>
          <div style={{ fontSize: "20px", fontWeight: 700, color: "var(--text-primary)", marginTop: "2px" }}>
            {totalTenantsCount} Salon
          </div>
        </div>
      </div>

      {/* Active Salon Card */}
      <div
        className={`admin-kpi-card clickable ${activeStatusFilter === "ACTIVE" ? "active-filter" : ""}`}
        style={{ borderLeft: "4px solid var(--color-info)" }}
        onClick={() => onSelectStatusFilter(activeStatusFilter === "ACTIVE" ? "ALL" : "ACTIVE")}
        title="Nhấn để lọc salon đang hoạt động"
      >
        <div
          style={{
            padding: "12px",
            borderRadius: "12px",
            backgroundColor: "var(--color-info-light)",
            color: "var(--color-info)",
            flexShrink: 0,
          }}
        >
          <Activity size={23} />
        </div>
        <div>
          <div style={{ fontSize: "12px", color: "var(--text-secondary)", fontWeight: 500 }}>
            Salon Hoạt Động
          </div>
          <div style={{ fontSize: "20px", fontWeight: 700, color: "var(--text-primary)", marginTop: "2px" }}>
            {activeTenantsCount} / {totalTenantsCount}
          </div>
        </div>
      </div>

      {/* Suspended Salon Card */}
      <div
        className={`admin-kpi-card clickable ${activeStatusFilter === "SUSPENDED" ? "active-filter" : ""}`}
        style={{ borderLeft: "4px solid var(--color-danger)" }}
        onClick={() =>
          onSelectStatusFilter(activeStatusFilter === "SUSPENDED" ? "ALL" : "SUSPENDED")
        }
        title="Nhấn để lọc salon đang bị khóa"
      >
        <div
          style={{
            padding: "12px",
            borderRadius: "12px",
            backgroundColor: "var(--color-danger-light)",
            color: "var(--color-danger)",
            flexShrink: 0,
          }}
        >
          <Lock size={23} />
        </div>
        <div>
          <div style={{ fontSize: "12px", color: "var(--text-secondary)", fontWeight: 500 }}>
            Đang Bị Khóa
          </div>
          <div style={{ fontSize: "20px", fontWeight: 700, color: "var(--text-primary)", marginTop: "2px" }}>
            {suspendedTenantsCount} Salon
          </div>
        </div>
      </div>
    </div>
  );
};
