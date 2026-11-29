import React, { useState, useEffect } from "react";
import {
  Users,
  DollarSign,
  Activity,
  Calendar,
  ShieldCheck,
  TrendingUp,
  TrendingDown,
  RefreshCw,
  ArrowRight,
  Database,
  Store,
} from "lucide-react";
import {
  formatCurrencyVND,
  formatDateVN,
  formatTimeAgo,
} from "@salon/shared-utils";
import { useWebSocket } from "../hooks/useWebSocket";
import { API_BASE, adminFetch } from "../utils/adminAuth";
import { EmptyState, ErrorBanner, SkeletonBox } from "../components/ui/StateViews";

interface DashboardProps {
  onNavigate?: (page: string) => void;
}

interface DashboardStats {
  mrr: number;
  mrrGrowth: number | null;
  totalTenants: number;
  activeTenants: number;
  suspendedTenants: number;
  uptime: string;
  startedAt: string;
  totalBookings: number;
  totalBranches: number;
  plansDistribution: { code: string; name: string; count: number }[];
  mrrHistory: { label: string; revenue: number }[];
}

interface RecentAction {
  id: string | number;
  type: "Tenant" | "Billing" | "Security" | "API";
  message: string;
  time: string;
  user: string;
}

interface HealthState {
  loading: boolean;
  error: boolean;
  database: { status: string; latency: number } | null;
  integrations: { key: string; name: string; status: string }[];
}

/** Bước chia trục đẹp (1, 2, 5 × 10^n) */
const niceStep = (value: number) => {
  if (value <= 0) return 1_000_000;
  const exp = Math.pow(10, Math.floor(Math.log10(value)));
  const f = value / exp;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * exp;
};

/** 1.500.000 → "1.5Tr", 800.000 → "800k" */
const formatShortVND = (value: number) => {
  if (value >= 1_000_000) return `${+(value / 1_000_000).toFixed(1)}Tr`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}k`;
  return `${value}`;
};

const PLAN_COLORS = [
  "var(--color-primary)",
  "var(--color-info)",
  "var(--color-warning)",
  "var(--color-success)",
  "var(--color-danger)",
  "hsl(280, 60%, 55%)",
];

const ACTION_BADGE_STYLE: Record<RecentAction["type"], { bg: string; color: string }> = {
  Tenant: { bg: "var(--color-primary-light)", color: "var(--color-primary)" },
  Billing: { bg: "var(--color-success-light)", color: "var(--color-success)" },
  Security: { bg: "var(--color-danger-light)", color: "var(--color-danger)" },
  API: { bg: "var(--color-warning-light)", color: "var(--color-warning)" },
};

const Dashboard: React.FC<DashboardProps> = ({ onNavigate }) => {
  const [statsData, setStatsData] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const [hoveredPointIdx, setHoveredPointIdx] = useState<number | null>(null);
  const [hoveredPlanCode, setHoveredPlanCode] = useState<string | null>(null);

  const [health, setHealth] = useState<HealthState>({
    loading: true,
    error: false,
    database: null,
    integrations: [],
  });

  const [actions, setActions] = useState<RecentAction[]>([]);

  const getDbMetric = (status: string, latency: number) => {
    if (status !== "UP") {
      return { text: "Mất kết nối", color: "var(--color-danger)", pct: 0 };
    }
    const pct = Math.max(5, Math.min(100, Math.round(100 - latency / 30)));
    if (latency < 80) return { text: `Tốt (${latency}ms)`, color: "var(--color-success)", pct };
    if (latency < 250) return { text: `Ổn định (${latency}ms)`, color: "var(--color-warning)", pct };
    return { text: `Phản hồi chậm (${latency}ms)`, color: "var(--color-warning)", pct };
  };

  const fetchAllHealth = async () => {
    setHealth((prev) => ({ ...prev, loading: true, error: false }));
    try {
      const res = await adminFetch(`${API_BASE}/super-admin/dashboard/health`);
      if (!res.ok) throw new Error();
      const data = await res.json();
      setHealth({
        loading: false,
        error: false,
        database: data.database,
        integrations: data.integrations || [],
      });
    } catch {
      setHealth({ loading: false, error: true, database: null, integrations: [] });
    }
  };

  const getActionType = (log: {
    action: string;
    path: string;
    status: string;
  }): RecentAction["type"] => {
    const text = log.action.toLowerCase();
    if (log.path.includes("/auth/") || log.status === "FAILED") return "Security";
    if (text.includes("hóa đơn") || text.includes("gói")) return "Billing";
    if (text.includes("cấu hình")) return "API";
    return "Tenant";
  };

  const fetchRecentActions = async () => {
    try {
      const res = await adminFetch(`${API_BASE}/super-admin/audit-logs?limit=8`);
      if (!res.ok) return;
      const { items: logs } = await res.json();
      setActions(
        logs.map((log: { id: string; action: string; path: string; status: string; timestamp: string; actor: string }) => ({
          id: log.id,
          type: getActionType(log),
          message: log.action,
          time: formatTimeAgo(log.timestamp),
          user: log.actor,
        })),
      );
    } catch {
      // Bỏ qua lỗi phụ tải hoạt động gần đây
    }
  };

  const fetchDashboardData = async (showLoading = true) => {
    try {
      if (showLoading) setLoading(true);
      setStatsError(null);
      const statsRes = await adminFetch(`${API_BASE}/super-admin/dashboard/stats`);
      if (!statsRes.ok) {
        const err = await statsRes.json().catch(() => null);
        throw new Error(err?.message || `HTTP ${statsRes.status}`);
      }
      const data: DashboardStats = await statsRes.json();
      setStatsData(data);
      setLastUpdated(new Date());
    } catch (err: unknown) {
      setStatsError(
        err instanceof Error ? err.message : "Không tải được số liệu tổng quan hệ thống.",
      );
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData(true);
    fetchAllHealth();
    fetchRecentActions();
  }, []);

  useWebSocket((event, payload) => {
    fetchDashboardData(false);

    let newAction: RecentAction | null = null;
    const timeStr = "Vừa xong";

    switch (event) {
      case "tenant.buy-plan":
        newAction = {
          id: Date.now(),
          type: "Billing",
          message: `Salon '${payload.tenantName}' đăng ký mua gói dịch vụ ${payload.planName}`,
          time: timeStr,
          user: "Hệ thống",
        };
        break;
      case "invoice.approved":
        newAction = {
          id: Date.now(),
          type: "Billing",
          message: `Duyệt hóa đơn ${payload.id} cho Salon '${payload.salonName}'`,
          time: timeStr,
          user: "Admin",
        };
        break;
      case "invoice.cancelled":
        newAction = {
          id: Date.now(),
          type: "Billing",
          message: `Từ chối hóa đơn ${payload.id} của Salon '${payload.salonName}'`,
          time: timeStr,
          user: "Admin",
        };
        break;
      case "tenant.created":
        newAction = {
          id: Date.now(),
          type: "Tenant",
          message: `Khởi tạo mới Salon '${payload.name}' (Gói ${payload.planCode})`,
          time: timeStr,
          user: "Admin",
        };
        break;
      case "tenant.status-updated":
        newAction = {
          id: Date.now(),
          type: "Tenant",
          message: `Cập nhật trạng thái Salon '${payload.name}' thành ${
            payload.status === "ACTIVE" ? "Hoạt động" : "Tạm ngưng"
          }`,
          time: timeStr,
          user: "Admin",
        };
        break;
      case "tenant.deleted":
        newAction = {
          id: Date.now(),
          type: "Tenant",
          message: `Xóa Salon '${payload.name}'`,
          time: timeStr,
          user: "Admin",
        };
        break;
      case "tenant.plan-changed":
        newAction = {
          id: Date.now(),
          type: "Tenant",
          message: `Đổi trực tiếp gói Salon '${payload.name}' thành ${payload.planCode}`,
          time: timeStr,
          user: "Admin",
        };
        break;
      default:
        break;
    }

    if (newAction) {
      setActions((prev) => [newAction!, ...prev.slice(0, 7)]);
    }
  });

  // Phân bổ gói dịch vụ
  const distribution = statsData?.plansDistribution ?? [];
  const totalPlanCount = distribution.reduce((sum, d) => sum + d.count, 0);
  let dashOffset = 0;
  const planSlices = distribution.map((d, i) => {
    const pct = totalPlanCount > 0 ? (d.count / totalPlanCount) * 100 : 0;
    const slice = {
      ...d,
      pct,
      offset: dashOffset,
      color: PLAN_COLORS[i % PLAN_COLORS.length],
    };
    dashOffset += pct;
    return slice;
  });

  // Biểu đồ MRR
  const mrrHistory = statsData?.mrrHistory ?? [];
  const totalSixMonths = mrrHistory.reduce((sum, m) => sum + m.revenue, 0);
  const mrrChart = (() => {
    const rawMax = Math.max(0, ...mrrHistory.map((m) => m.revenue));
    const step = niceStep(rawMax / 3);
    const max = step * 3;
    const toY = (v: number) => 150 - (v / max) * 128;
    const points = mrrHistory.map((m, i) => ({
      ...m,
      x: mrrHistory.length > 1 ? 38 + (i * 432) / (mrrHistory.length - 1) : 254,
      y: toY(m.revenue),
    }));
    return {
      points,
      linePath: points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" "),
      ticks: [0, 1, 2, 3].map((i) => ({ value: step * i, y: toY(step * i) })),
    };
  })();

  const hoveredPoint =
    hoveredPointIdx !== null && mrrChart.points[hoveredPointIdx]
      ? mrrChart.points[hoveredPointIdx]
      : null;

  const mrrGrowth = statsData?.mrrGrowth ?? null;

  if (loading && !statsData) {
    return (
      <div className="animate-fade-in" style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
        <div className="admin-kpi-grid">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="admin-kpi-card">
              <SkeletonBox width={48} height={48} borderRadius={12} />
              <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "8px" }}>
                <SkeletonBox width="60%" height={12} />
                <SkeletonBox width="80%" height={22} />
                <SkeletonBox width="50%" height={11} />
              </div>
            </div>
          ))}
        </div>
        <div className="admin-grid-2-1">
          <div className="card" style={{ height: "340px" }}>
            <SkeletonBox width="45%" height={18} style={{ marginBottom: "18px" }} />
            <SkeletonBox width="100%" height={240} borderRadius={10} />
          </div>
          <div className="card" style={{ height: "340px" }}>
            <SkeletonBox width="55%" height={18} style={{ marginBottom: "18px" }} />
            <SkeletonBox width="100%" height={240} borderRadius={10} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="animate-fade-in" style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      {/* Header bar */}
      <div className="admin-page-header">
        <div>
          <p style={{ margin: 0, fontSize: "13px", color: "var(--text-secondary)" }}>
            Theo dõi doanh thu gói SaaS, tình trạng salon và nhật ký vận hành theo thời gian thực
            {lastUpdated && (
              <span style={{ color: "var(--text-muted)" }}>
                {" · "}Cập nhật lúc {lastUpdated.toLocaleTimeString("vi-VN")}
              </span>
            )}
          </p>
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              fetchDashboardData(false);
              fetchAllHealth();
              fetchRecentActions();
            }}
          >
            <RefreshCw size={14} />
            Làm mới
          </button>
          {onNavigate && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onNavigate("tenants")}
            >
              <Store size={14} />
              Quản lý Salon
            </button>
          )}
        </div>
      </div>

      {statsError && (
        <ErrorBanner message={statsError} onRetry={() => fetchDashboardData(true)} />
      )}

      {/* 4 KPI Cards */}
      <div className="admin-kpi-grid">
        {/* MRR */}
        <div
          className={`admin-kpi-card ${onNavigate ? "clickable" : ""}`}
          onClick={() => onNavigate?.("subscriptions")}
        >
          <div
            style={{
              backgroundColor: "var(--color-primary-light)",
              color: "var(--color-primary)",
              borderRadius: "12px",
              width: "48px",
              height: "48px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <DollarSign size={23} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: "12px", color: "var(--text-secondary)", fontWeight: 500 }}>
              Doanh thu phí dịch vụ (MRR)
            </div>
            <div
              style={{
                fontSize: "20px",
                fontWeight: 700,
                color: "var(--text-primary)",
                margin: "3px 0",
              }}
            >
              {statsData ? formatCurrencyVND(statsData.mrr) : "0 đ"}
            </div>
            <div
              style={{
                fontSize: "11.5px",
                color:
                  mrrGrowth == null
                    ? "var(--text-muted)"
                    : mrrGrowth >= 0
                      ? "var(--color-success)"
                      : "var(--color-danger)",
                display: "flex",
                alignItems: "center",
                gap: "4px",
                fontWeight: mrrGrowth != null ? 600 : 400,
              }}
            >
              {mrrGrowth != null &&
                (mrrGrowth >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />)}
              <span>
                {mrrGrowth == null
                  ? "Chưa có tháng trước để so sánh"
                  : `${mrrGrowth >= 0 ? "+" : ""}${mrrGrowth}% so với tháng trước`}
              </span>
            </div>
          </div>
        </div>

        {/* Total Tenants */}
        <div
          className={`admin-kpi-card ${onNavigate ? "clickable" : ""}`}
          onClick={() => onNavigate?.("tenants")}
        >
          <div
            style={{
              backgroundColor: "var(--color-success-light)",
              color: "var(--color-success)",
              borderRadius: "12px",
              width: "48px",
              height: "48px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <Users size={23} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: "12px", color: "var(--text-secondary)", fontWeight: 500 }}>
              Tổng số Salon (Tenants)
            </div>
            <div
              style={{
                fontSize: "20px",
                fontWeight: 700,
                color: "var(--text-primary)",
                margin: "3px 0",
              }}
            >
              {statsData ? `${statsData.totalTenants} Salon` : "0 Salon"}
            </div>
            <div style={{ fontSize: "11.5px", color: "var(--text-muted)" }}>
              {statsData
                ? `${statsData.activeTenants} hoạt động · ${statsData.suspendedTenants} tạm ngưng`
                : "0 hoạt động · 0 tạm ngưng"}
            </div>
          </div>
        </div>

        {/* API Uptime */}
        <div className="admin-kpi-card">
          <div
            style={{
              backgroundColor: "var(--color-warning-light)",
              color: "var(--color-warning)",
              borderRadius: "12px",
              width: "48px",
              height: "48px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <Activity size={23} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: "12px", color: "var(--text-secondary)", fontWeight: 500 }}>
              Thời gian hoạt động API
            </div>
            <div
              style={{
                fontSize: "20px",
                fontWeight: 700,
                color: "var(--text-primary)",
                margin: "3px 0",
              }}
            >
              {statsData ? statsData.uptime : "—"}
            </div>
            <div style={{ fontSize: "11.5px", color: "var(--text-muted)" }}>
              {statsData?.startedAt
                ? `Liên tục từ ${formatDateVN(statsData.startedAt)}`
                : "Chưa có dữ liệu"}
            </div>
          </div>
        </div>

        {/* Total Bookings */}
        <div className="admin-kpi-card">
          <div
            style={{
              backgroundColor: "var(--color-danger-light)",
              color: "var(--color-danger)",
              borderRadius: "12px",
              width: "48px",
              height: "48px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <Calendar size={23} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: "12px", color: "var(--text-secondary)", fontWeight: 500 }}>
              Lượt đặt lịch toàn sàn
            </div>
            <div
              style={{
                fontSize: "20px",
                fontWeight: 700,
                color: "var(--text-primary)",
                margin: "3px 0",
              }}
            >
              {statsData ? `${statsData.totalBookings.toLocaleString("vi-VN")} lượt` : "0 lượt"}
            </div>
            <div style={{ fontSize: "11.5px", color: "var(--text-muted)" }}>
              Trên {statsData ? statsData.totalBranches : 0} chi nhánh đang quản lý
            </div>
          </div>
        </div>
      </div>

      {/* Charts Section */}
      <div className="admin-grid-2-1">
        {/* MRR Growth Chart Card */}
        <div className="card" style={{ display: "flex", flexDirection: "column", minHeight: "340px" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              flexWrap: "wrap",
              gap: "8px",
              marginBottom: "16px",
            }}
          >
            <div>
              <h3 className="card-title" style={{ margin: 0 }}>
                Tăng Trưởng Doanh Thu (MRR)
              </h3>
              <span style={{ fontSize: "12px", color: "var(--text-secondary)" }}>
                6 tháng gần nhất (hóa đơn đã thanh toán)
              </span>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontSize: "11px", color: "var(--text-muted)" }}>Tổng 6 tháng</div>
              <div style={{ fontSize: "15px", fontWeight: 700, color: "var(--color-primary)" }}>
                {formatCurrencyVND(totalSixMonths)}
              </div>
            </div>
          </div>

          <div style={{ flex: 1, width: "100%", minHeight: "220px", position: "relative" }}>
            {hoveredPoint && (
              <div
                style={{
                  position: "absolute",
                  top: "6px",
                  right: "8px",
                  padding: "6px 12px",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: "hsl(222, 32%, 14%)",
                  color: "white",
                  fontSize: "12px",
                  boxShadow: "var(--shadow-md)",
                  pointerEvents: "none",
                  zIndex: 5,
                }}
              >
                <span style={{ color: "rgba(255,255,255,0.7)" }}>{hoveredPoint.label}: </span>
                <strong>{formatCurrencyVND(hoveredPoint.revenue)}</strong>
              </div>
            )}

            <svg
              className="notranslate"
              viewBox="0 0 500 190"
              style={{ width: "100%", height: "100%", overflow: "visible" }}
              onMouseLeave={() => setHoveredPointIdx(null)}
            >
              <defs>
                <linearGradient id="chartGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-primary)" stopOpacity="0.24" />
                  <stop offset="100%" stopColor="var(--color-primary)" stopOpacity="0" />
                </linearGradient>
              </defs>

              {mrrChart.ticks.map((tick) => (
                <g key={tick.value}>
                  <line
                    x1="38"
                    y1={tick.y}
                    x2="470"
                    y2={tick.y}
                    stroke="var(--border-color)"
                    strokeWidth={tick.value === 0 ? 1 : 0.6}
                    strokeDasharray={tick.value === 0 ? undefined : "4 3"}
                  />
                  <text
                    x="32"
                    y={tick.y + 3.5}
                    fill="var(--text-muted)"
                    fontSize="9.5"
                    textAnchor="end"
                  >
                    {formatShortVND(tick.value)}
                  </text>
                </g>
              ))}

              {mrrChart.points.length > 0 && (
                <>
                  <path
                    d={`${mrrChart.linePath} L ${mrrChart.points[mrrChart.points.length - 1].x} 150 L ${mrrChart.points[0].x} 150 Z`}
                    fill="url(#chartGradient)"
                  />
                  <path
                    d={mrrChart.linePath}
                    fill="none"
                    stroke="var(--color-primary)"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </>
              )}

              {hoveredPoint && (
                <line
                  x1={hoveredPoint.x}
                  y1="16"
                  x2={hoveredPoint.x}
                  y2="150"
                  stroke="var(--color-primary)"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                  opacity="0.6"
                />
              )}

              {mrrChart.points.map((p, idx) => {
                const isActive = hoveredPointIdx === idx;
                return (
                  <g
                    key={p.label}
                    style={{ cursor: "pointer" }}
                    onMouseEnter={() => setHoveredPointIdx(idx)}
                  >
                    <rect x={p.x - 28} y={10} width={56} height={165} fill="transparent" />
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={isActive ? 6 : 4}
                      fill="white"
                      stroke="var(--color-primary)"
                      strokeWidth={isActive ? 3 : 2.5}
                    />
                    <text
                      x={p.x}
                      y="172"
                      fill={isActive ? "var(--color-primary)" : "var(--text-secondary)"}
                      fontWeight={isActive ? 700 : 500}
                      fontSize="10"
                      textAnchor="middle"
                    >
                      {p.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Plans Distribution Donut */}
        <div className="card" style={{ display: "flex", flexDirection: "column", minHeight: "340px" }}>
          <div style={{ marginBottom: "16px" }}>
            <h3 className="card-title" style={{ margin: 0 }}>
              Phân Bố Gói Dịch Vụ
            </h3>
            <span style={{ fontSize: "12px", color: "var(--text-secondary)" }}>
              Tỷ trọng salon theo từng gói cước
            </span>
          </div>

          <div
            style={{
              flex: 1,
              display: "flex",
              flexWrap: "wrap",
              gap: "20px",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            {/* Donut SVG with center total */}
            <div
              style={{
                position: "relative",
                width: "152px",
                height: "152px",
                flexShrink: 0,
                margin: "0 auto",
              }}
            >
              <svg
                className="notranslate"
                width="152"
                height="152"
                viewBox="0 0 36 36"
                style={{ transform: "rotate(-90deg)" }}
              >
                {planSlices
                  .filter((sl) => sl.pct > 0)
                  .map((sl) => {
                    const isHovered = hoveredPlanCode === sl.code;
                    return (
                      <circle
                        key={sl.code}
                        cx="18"
                        cy="18"
                        r="15.915"
                        fill="transparent"
                        stroke={sl.color}
                        strokeWidth={isHovered ? "5" : "4.2"}
                        strokeDasharray={`${sl.pct} ${100 - sl.pct}`}
                        strokeDashoffset={`-${sl.offset}`}
                        style={{
                          cursor: "pointer",
                          opacity: hoveredPlanCode && !isHovered ? 0.4 : 1,
                          transition: "opacity 0.15s ease, stroke-width 0.15s ease",
                        }}
                        onMouseEnter={() => setHoveredPlanCode(sl.code)}
                        onMouseLeave={() => setHoveredPlanCode(null)}
                      />
                    );
                  })}
                {totalPlanCount === 0 && (
                  <circle
                    cx="18"
                    cy="18"
                    r="15.915"
                    fill="transparent"
                    stroke="var(--border-color)"
                    strokeWidth="4.2"
                  />
                )}
              </svg>
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  pointerEvents: "none",
                }}
              >
                <span style={{ fontSize: "22px", fontWeight: 800, color: "var(--text-primary)", lineHeight: 1 }}>
                  {totalPlanCount}
                </span>
                <span style={{ fontSize: "11px", color: "var(--text-muted)", marginTop: "3px" }}>
                  Salon
                </span>
              </div>
            </div>

            {/* Legends with progress bars */}
            <div
              style={{
                flex: "1 1 160px",
                display: "flex",
                flexDirection: "column",
                gap: "12px",
                maxHeight: "230px",
                overflowY: "auto",
              }}
            >
              {totalPlanCount === 0 ? (
                <span style={{ fontSize: "13px", color: "var(--text-muted)" }}>
                  Chưa có dữ liệu
                </span>
              ) : (
                planSlices.map((sl) => {
                  const isHovered = hoveredPlanCode === sl.code;
                  return (
                    <div
                      key={sl.code}
                      onMouseEnter={() => setHoveredPlanCode(sl.code)}
                      onMouseLeave={() => setHoveredPlanCode(null)}
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "4px",
                        padding: "4px 6px",
                        borderRadius: "6px",
                        backgroundColor: isHovered ? "var(--admin-surface-hover)" : "transparent",
                        cursor: "pointer",
                        transition: "background-color 0.12s ease",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          fontSize: "12.5px",
                        }}
                      >
                        <span style={{ display: "flex", alignItems: "center", gap: "7px", fontWeight: 600 }}>
                          <span
                            style={{
                              width: "8px",
                              height: "8px",
                              borderRadius: "50%",
                              backgroundColor: sl.color,
                              flexShrink: 0,
                            }}
                          />
                          {sl.name}
                        </span>
                        <span style={{ fontWeight: 700, color: "var(--text-primary)" }}>
                          {sl.count}{" "}
                          <span style={{ fontWeight: 500, color: "var(--text-muted)", fontSize: "11.5px" }}>
                            ({Math.round(sl.pct)}%)
                          </span>
                        </span>
                      </div>
                      <div
                        style={{
                          height: "4px",
                          backgroundColor: "var(--border-color)",
                          borderRadius: "var(--radius-full)",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            height: "100%",
                            width: `${sl.pct}%`,
                            backgroundColor: sl.color,
                            borderRadius: "var(--radius-full)",
                          }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom 2 columns: Recent Actions + System Health */}
      <div className="admin-grid-2">
        {/* Recent Audit Log events */}
        <div className="card" style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "14px",
            }}
          >
            <h3
              className="card-title"
              style={{ display: "flex", alignItems: "center", gap: "8px", margin: 0 }}
            >
              <ShieldCheck size={18} color="var(--color-primary)" />
              Hoạt Động Gần Đây
            </h3>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate("logs")}
                style={{
                  background: "none",
                  border: "none",
                  color: "var(--color-primary)",
                  fontSize: "12.5px",
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                Xem tất cả <ArrowRight size={13} />
              </button>
            )}
          </div>

          {actions.length === 0 ? (
            <EmptyState
              title="Chưa có hoạt động gần đây"
              description="Các thao tác tạo salon, duyệt hóa đơn và bảo mật sẽ hiển thị tại đây."
            />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {actions.map((action, idx) => {
                const badgeStyle = ACTION_BADGE_STYLE[action.type];
                return (
                  <div
                    key={action.id}
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: "12px",
                      paddingBottom: idx === actions.length - 1 ? 0 : "10px",
                      borderBottom:
                        idx === actions.length - 1
                          ? "none"
                          : "1px solid var(--admin-border-subtle)",
                    }}
                  >
                    <span
                      className="badge"
                      style={{
                        backgroundColor: badgeStyle.bg,
                        color: badgeStyle.color,
                        fontSize: "10.5px",
                        fontWeight: 700,
                        minWidth: "66px",
                        justifyContent: "center",
                        flexShrink: 0,
                        marginTop: "2px",
                      }}
                    >
                      {action.type}
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p
                        style={{
                          fontSize: "13px",
                          color: "var(--text-primary)",
                          margin: "0 0 2px 0",
                          fontWeight: 500,
                          lineHeight: 1.4,
                        }}
                      >
                        {action.message}
                      </p>
                      <div style={{ fontSize: "11.5px", color: "var(--text-muted)" }}>
                        {action.time} · Thực hiện bởi <strong style={{ color: "var(--text-secondary)" }}>{action.user}</strong>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* System Health */}
        <div className="card" style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "16px",
            }}
          >
            <h3
              className="card-title"
              style={{ display: "flex", alignItems: "center", gap: "8px", margin: 0 }}
            >
              <Database size={18} color="var(--color-primary)" />
              Tình Trạng Hệ Thống
            </h3>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ height: "30px", padding: "0 10px", fontSize: "12px" }}
              onClick={fetchAllHealth}
              disabled={health.loading}
            >
              <RefreshCw size={12} className={health.loading ? "animate-spin" : ""} />
              Kiểm tra
            </button>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "14px", flex: 1 }}>
            {health.loading ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <SkeletonBox height={56} borderRadius={8} />
                <SkeletonBox height={34} borderRadius={8} />
                <SkeletonBox height={34} borderRadius={8} />
              </div>
            ) : health.error || !health.database ? (
              <ErrorBanner
                message="Không kiểm tra được tình trạng hệ thống."
                onRetry={fetchAllHealth}
              />
            ) : (
              <>
                {(() => {
                  const metric = getDbMetric(health.database.status, health.database.latency);
                  return (
                    <div
                      style={{
                        padding: "12px 14px",
                        borderRadius: "var(--radius-sm)",
                        backgroundColor: "var(--bg-app)",
                        border: "1px solid var(--border-color)",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          marginBottom: "8px",
                          fontSize: "13px",
                        }}
                      >
                        <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>
                          Cơ sở dữ liệu (PostgreSQL)
                        </span>
                        <span style={{ color: metric.color, fontWeight: 700, fontSize: "12px" }}>
                          {metric.text}
                        </span>
                      </div>
                      <div
                        style={{
                          height: "6px",
                          backgroundColor: "var(--border-color)",
                          borderRadius: "var(--radius-full)",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            height: "6px",
                            backgroundColor: metric.color,
                            borderRadius: "var(--radius-full)",
                            width: `${metric.pct}%`,
                            transition: "width 0.6s cubic-bezier(0.4, 0, 0.2, 1)",
                          }}
                        />
                      </div>
                    </div>
                  );
                })()}

                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  {health.integrations.map((it) => (
                    <div
                      key={it.key}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "10px 12px",
                        borderRadius: "var(--radius-sm)",
                        border: "1px solid var(--admin-border-subtle)",
                        fontSize: "13px",
                      }}
                    >
                      <span style={{ fontWeight: 500, color: "var(--text-primary)" }}>
                        {it.name}
                      </span>
                      <span
                        className="badge"
                        style={{
                          backgroundColor: "hsl(210, 30%, 94%)",
                          color: "var(--text-secondary)",
                          fontSize: "11.5px",
                        }}
                      >
                        {it.status === "NOT_INTEGRATED" ? "Chưa tích hợp" : it.status}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
