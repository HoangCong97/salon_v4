import React, { useState, useEffect } from "react";
import {
  Users,
  DollarSign,
  Activity,
  Calendar,
  ShieldCheck,
  TrendingUp,
  RefreshCw,
} from "lucide-react";
import {
  formatCurrencyVND,
  formatDateVN,
  formatTimeAgo,
} from "@salon/shared-utils";
import { useWebSocket } from "../hooks/useWebSocket";

const Dashboard: React.FC = () => {
  // State for database analytics data
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  // State for individual system health connection metrics
  const [health, setHealth] = useState<
    Record<
      string,
      { loading: boolean; status: string | null; latency: number | null }
    >
  >({
    database: { loading: true, status: null, latency: null },
    twilio: { loading: true, status: null, latency: null },
    sendgrid: { loading: true, status: null, latency: null },
    vnpay: { loading: true, status: null, latency: null },
    ai: { loading: true, status: null, latency: null },
  });

  const getMetricDetails = (
    status: string | null,
    latency: number | null,
    isDb = false,
  ) => {
    if (status !== "UP") {
      return {
        text: "Mất kết nối",
        color: "var(--color-danger)",
        pct: 0,
      };
    }

    const lat = latency || 0;

    // Calculate speed score: 0ms is 100%, 3000ms is 0%
    const pct = Math.max(5, Math.min(100, Math.round(100 - lat / 30)));

    if (isDb) {
      if (lat < 80) {
        return {
          text: `Tốt (Ping: ${lat}ms)`,
          color: "var(--color-success)",
          pct,
        };
      } else if (lat < 250) {
        return {
          text: `Ổn định (Ping: ${lat}ms)`,
          color: "var(--color-warning)",
          pct,
        };
      } else {
        return {
          text: `Phản hồi chậm (Ping: ${lat}ms)`,
          color: "var(--color-warning)",
          pct,
        };
      }
    }

    // External APIs (SendGrid, VNPAY, Twilio, DeepSeek)
    if (lat < 300) {
      return {
        text: `Tốt (Ping: ${lat}ms)`,
        color: "var(--color-success)",
        pct,
      };
    } else if (lat < 800) {
      return {
        text: `Ổn định (Ping: ${lat}ms)`,
        color: "var(--color-warning)",
        pct,
      };
    } else {
      return {
        text: `Phản hồi chậm (Ping: ${lat}ms)`,
        color: "var(--color-warning)",
        pct,
      };
    }
  };

  const fetchHealthForItem = async (key: string, endpoint: string) => {
    setHealth((prev) => ({
      ...prev,
      [key]: { ...prev[key], loading: true },
    }));
    try {
      const res = await fetch(endpoint);
      if (res.ok) {
        const data = await res.json();
        setHealth((prev) => ({
          ...prev,
          [key]: { loading: false, status: data.status, latency: data.latency },
        }));
      } else {
        setHealth((prev) => ({
          ...prev,
          [key]: { loading: false, status: "DOWN", latency: 0 },
        }));
      }
    } catch (error) {
      setHealth((prev) => ({
        ...prev,
        [key]: { loading: false, status: "DOWN", latency: 0 },
      }));
    }
  };

  const fetchAllHealth = () => {
    fetchHealthForItem(
      "database",
      "http://localhost:3000/api/super-admin/dashboard/health/database",
    );
    fetchHealthForItem(
      "twilio",
      "http://localhost:3000/api/super-admin/dashboard/health/twilio",
    );
    fetchHealthForItem(
      "sendgrid",
      "http://localhost:3000/api/super-admin/dashboard/health/sendgrid",
    );
    fetchHealthForItem(
      "vnpay",
      "http://localhost:3000/api/super-admin/dashboard/health/vnpay",
    );
    fetchHealthForItem(
      "ai",
      "http://localhost:3000/api/super-admin/dashboard/health/ai",
    );
  };

  const isAnyHealthLoading = Object.values(health).some((item) => item.loading);

  const [actions, setActions] = useState<
    {
      id: string | number;
      type: string;
      message: string;
      time: string;
      user: string;
    }[]
  >([]);

  // Phân loại nhật ký để tô màu nhãn
  const getActionType = (log: { action: string; path: string; status: string }) => {
    const text = log.action.toLowerCase();
    if (log.path.includes("/auth/") || log.status === "FAILED") return "Security";
    if (text.includes("hóa đơn") || text.includes("gói")) return "Billing";
    if (text.includes("cấu hình")) return "API";
    return "Tenant";
  };

  // Hoạt động gần đây lấy từ bảng nhật ký hệ thống (sys_audit_logs)
  const fetchRecentActions = async () => {
    try {
      const res = await fetch(
        "http://localhost:3000/api/super-admin/audit-logs?limit=8",
      );
      if (!res.ok) return;
      const logs = await res.json();
      setActions(
        logs.map((log: any) => ({
          id: log.id,
          type: getActionType(log),
          message: log.action,
          time: formatTimeAgo(log.timestamp),
          user: log.actor,
        })),
      );
    } catch (error) {
      console.error("Failed to fetch recent actions:", error);
    }
  };

  const fetchDashboardData = async (showLoading = true) => {
    try {
      if (showLoading) setLoading(true);
      const statsRes = await fetch(
        "http://localhost:3000/api/super-admin/dashboard/stats",
      );

      if (statsRes.ok) {
        const statsData = await statsRes.json();
        setData({ stats: statsData });
      }
    } catch (error) {
      console.error("Failed to fetch dashboard data:", error);
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData(true);
    fetchAllHealth();
    fetchRecentActions();
  }, []);

  // Lắng nghe sự kiện WebSocket để cập nhật dashboard real-time
  useWebSocket((event, data) => {
    console.log("Dashboard WebSocket event:", event, data);

    // Tải lại các số liệu thống kê (không hiện loading spinner quay tròn gây khó chịu)
    fetchDashboardData(false);

    let newAction = null;
    const timeStr = "Vừa xong";

    switch (event) {
      case "tenant.buy-plan":
        newAction = {
          id: Date.now(),
          type: "Billing",
          message: `Salon '${data.tenantName}' đăng ký mua gói dịch vụ ${data.planName}`,
          time: timeStr,
          user: "Hệ thống",
        };
        break;
      case "invoice.approved":
        newAction = {
          id: Date.now(),
          type: "Billing",
          message: `Duyệt hóa đơn ${data.id} cho Salon '${data.salonName}'`,
          time: timeStr,
          user: "Admin",
        };
        break;
      case "tenant.created":
        newAction = {
          id: Date.now(),
          type: "Tenant",
          message: `Khởi tạo mới Salon '${data.name}' (Gói ${data.planCode})`,
          time: timeStr,
          user: "Admin",
        };
        break;
      case "tenant.status-updated":
        newAction = {
          id: Date.now(),
          type: "Tenant",
          message: `Cập nhật trạng thái Salon '${data.name}' thành ${data.status === "ACTIVE" ? "Hoạt động" : "Tạm ngưng"}`,
          time: timeStr,
          user: "Admin",
        };
        break;
      case "tenant.plan-changed":
        newAction = {
          id: Date.now(),
          type: "Tenant",
          message: `Đổi trực tiếp gói Salon '${data.name}' thành ${data.planCode}`,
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

  // Compute plan distribution
  let premiumCount = 42;
  let basicCount = 29;
  let freeCount = 13;

  if (data?.stats?.plansDistribution) {
    premiumCount = data.stats.plansDistribution.premium;
    basicCount = data.stats.plansDistribution.basic;
    freeCount = data.stats.plansDistribution.free;
  }

  const totalFiltered = premiumCount + basicCount + freeCount || 1;
  const premiumPct = Math.round((premiumCount / totalFiltered) * 100);
  const basicPct = Math.round((basicCount / totalFiltered) * 100);
  const freePct = 100 - premiumPct - basicPct; // make sure it sums to 100

  // KPI Metrics Data
  const stats = [
    {
      title: "Doanh thu phí dịch vụ (MRR)",
      value: data?.stats ? formatCurrencyVND(data.stats.mrr) : "0 đ",
      growth:
        data?.stats?.mrrGrowth == null
          ? "Chưa có doanh thu tháng trước để so sánh"
          : `${data.stats.mrrGrowth >= 0 ? "+" : ""}${data.stats.mrrGrowth}% so với tháng trước`,
      icon: DollarSign,
      color: "var(--color-primary)",
      lightColor: "var(--color-primary-light)",
    },
    {
      title: "Tổng số Salon (Tenants)",
      value: data?.stats ? `${data.stats.totalTenants} Salon` : "0 Salon",
      growth: data?.stats
        ? `${data.stats.activeTenants} đang hoạt động / ${data.stats.suspendedTenants} tạm ngưng`
        : "0 đang hoạt động / 0 tạm ngưng",
      icon: Users,
      color: "var(--color-success)",
      lightColor: "var(--color-success-light)",
    },
    {
      title: "Chỉ số kết nối (API Uptime)",
      value: data?.stats ? data.stats.uptime : "—",
      growth: data?.stats?.startedAt
        ? `Backend chạy liên tục từ ${formatDateVN(data.stats.startedAt)}`
        : "Chưa có dữ liệu",
      icon: Activity,
      color: "var(--color-warning)",
      lightColor: "var(--color-warning-light)",
    },
    {
      title: "Lượt đặt lịch toàn sàn",
      value: data?.stats
        ? `${data.stats.totalBookings.toLocaleString("vi-VN")} lượt`
        : "0 lượt",
      growth: `Tổng cộng ${data?.stats ? data.stats.totalBranches : 0} chi nhánh`,
      icon: Calendar,
      color: "var(--color-danger)",
      lightColor: "var(--color-danger-light)",
    },
  ];

  if (loading) {
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          height: "100%",
          minHeight: "400px",
          flexDirection: "column",
          gap: "12px",
          color: "var(--text-secondary)",
        }}
      >
        <div
          className="animate-spin"
          style={{
            width: "32px",
            height: "32px",
            border: "3px solid var(--border-color)",
            borderTopColor: "var(--color-primary)",
            borderRadius: "50%",
          }}
        />
        <span style={{ fontWeight: 500, fontSize: "14px" }}>
          Đang tải số liệu hệ thống...
        </span>
      </div>
    );
  }

  return (
    <div
      className="animate-fade-in"
      style={{ display: "flex", flexDirection: "column", gap: "24px" }}
    >
      {/* 4 columns KPI grid */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
          gap: "20px",
        }}
      >
        {stats.map((stat, idx) => {
          const Icon = stat.icon;
          return (
            <div
              key={idx}
              className="card"
              style={{
                display: "flex",
                alignItems: "center",
                gap: "16px",
                transition: "transform 0.15s ease",
              }}
            >
              <div
                style={{
                  backgroundColor: stat.lightColor,
                  color: stat.color,
                  borderRadius: "var(--radius-md)",
                  width: "48px",
                  height: "48px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <Icon size={24} />
              </div>
              <div style={{ flexGrow: 1 }}>
                <span
                  style={{
                    fontSize: "12px",
                    color: "var(--text-secondary)",
                    fontWeight: 500,
                  }}
                >
                  {stat.title}
                </span>
                <h3
                  style={{
                    fontSize: "20px",
                    fontWeight: 700,
                    margin: "2px 0 4px 0",
                    color: "var(--text-primary)",
                  }}
                >
                  {stat.value}
                </h3>
                <span
                  style={{
                    fontSize: "11px",
                    color: "var(--text-muted)",
                    display: "flex",
                    alignItems: "center",
                    gap: "4px",
                  }}
                >
                  <TrendingUp size={12} color="var(--color-success)" />
                  {stat.growth}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Charts section (CSS Grid layout 2 columns) */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "2fr 1.3fr",
          gap: "20px",
        }}
      >
        {/* MRR Growth Chart Card */}
        <div
          className="card"
          style={{ display: "flex", flexDirection: "column", height: "350px" }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "20px",
            }}
          >
            <h3 className="card-title" style={{ margin: 0 }}>
              Biểu đồ Tăng Trưởng Doanh Thu (MRR)
            </h3>
            <span
              style={{
                fontSize: "12px",
                color: "var(--text-secondary)",
                fontWeight: 500,
              }}
            >
              Năm 2026 (Triệu VNĐ)
            </span>
          </div>

          {/* Custom SVG Line Chart - Bounded inside viewBox */}
          <div
            style={{
              flexGrow: 1,
              width: "100%",
              height: "220px",
              position: "relative",
            }}
          >
            <svg
              className="notranslate"
              {...({ translate: "no" } as any)}
              viewBox="0 0 500 200"
              style={{ width: "100%", height: "100%" }}
            >
              <defs>
                <linearGradient id="chartGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor="var(--color-primary)"
                    stopOpacity="0.2"
                  />
                  <stop
                    offset="100%"
                    stopColor="var(--color-primary)"
                    stopOpacity="0"
                  />
                </linearGradient>
              </defs>

              {/* Grid Lines */}
              <line
                x1="30"
                y1="30"
                x2="470"
                y2="30"
                stroke="var(--border-color)"
                strokeWidth="0.5"
                strokeDasharray="4"
              />
              <line
                x1="30"
                y1="70"
                x2="470"
                y2="70"
                stroke="var(--border-color)"
                strokeWidth="0.5"
                strokeDasharray="4"
              />
              <line
                x1="30"
                y1="110"
                x2="470"
                y2="110"
                stroke="var(--border-color)"
                strokeWidth="0.5"
                strokeDasharray="4"
              />
              <line
                x1="30"
                y1="150"
                x2="470"
                y2="150"
                stroke="var(--border-color)"
                strokeWidth="1"
              />

              {/* Chart Line Path */}
              <path
                d="M 30 145 C 100 120, 150 120, 200 100 C 250 80, 300 70, 370 50 C 420 30, 440 25, 470 20"
                fill="none"
                stroke="var(--color-primary)"
                strokeWidth="3"
                strokeLinecap="round"
              />

              {/* Fill Gradient Area under path */}
              <path
                d="M 30 145 C 100 120, 150 120, 200 100 C 250 80, 300 70, 370 50 C 420 30, 440 25, 470 20 L 470 150 L 30 150 Z"
                fill="url(#chartGradient)"
              />

              {/* Data points */}
              <circle
                cx="30"
                cy="145"
                r="4"
                fill="white"
                stroke="var(--color-primary)"
                strokeWidth="2.5"
              />
              <circle
                cx="118"
                cy="123"
                r="4"
                fill="white"
                stroke="var(--color-primary)"
                strokeWidth="2.5"
              />
              <circle
                cx="206"
                cy="98"
                r="4"
                fill="white"
                stroke="var(--color-primary)"
                strokeWidth="2.5"
              />
              <circle
                cx="294"
                cy="71"
                r="4"
                fill="white"
                stroke="var(--color-primary)"
                strokeWidth="2.5"
              />
              <circle
                cx="382"
                cy="46"
                r="4"
                fill="white"
                stroke="var(--color-primary)"
                strokeWidth="2.5"
              />
              <circle
                cx="470"
                cy="20"
                r="4"
                fill="white"
                stroke="var(--color-primary)"
                strokeWidth="2.5"
              />

              {/* Labels - Placed cleanly inside bounds */}
              <text
                x="30"
                y="172"
                fill="var(--text-secondary)"
                fontSize="10"
                textAnchor="middle"
              >
                T1
              </text>
              <text
                x="118"
                y="172"
                fill="var(--text-secondary)"
                fontSize="10"
                textAnchor="middle"
              >
                T2
              </text>
              <text
                x="206"
                y="172"
                fill="var(--text-secondary)"
                fontSize="10"
                textAnchor="middle"
              >
                T3
              </text>
              <text
                x="294"
                y="172"
                fill="var(--text-secondary)"
                fontSize="10"
                textAnchor="middle"
              >
                T4
              </text>
              <text
                x="382"
                y="172"
                fill="var(--text-secondary)"
                fontSize="10"
                textAnchor="middle"
              >
                T5
              </text>
              <text
                x="470"
                y="172"
                fill="var(--text-secondary)"
                fontSize="10"
                textAnchor="middle"
              >
                T6
              </text>

              {/* Y Axis Values */}
              <text
                x="24"
                y="34"
                fill="var(--text-muted)"
                fontSize="9"
                textAnchor="end"
              >
                140Tr
              </text>
              <text
                x="24"
                y="74"
                fill="var(--text-muted)"
                fontSize="9"
                textAnchor="end"
              >
                100Tr
              </text>
              <text
                x="24"
                y="114"
                fill="var(--text-muted)"
                fontSize="9"
                textAnchor="end"
              >
                60Tr
              </text>
              <text
                x="24"
                y="154"
                fill="var(--text-muted)"
                fontSize="9"
                textAnchor="end"
              >
                20Tr
              </text>
            </svg>
          </div>
        </div>

        {/* Tenant Distribution Subscription Gói Dịch Vụ */}
        <div
          className="card"
          style={{ display: "flex", flexDirection: "column", height: "350px" }}
        >
          <h3 className="card-title" style={{ marginBottom: "15px" }}>
            Phân Bố Gói Dịch Vụ
          </h3>

          {/* Side-by-side Flexbox layout */}
          <div
            style={{
              flexGrow: 1,
              display: "flex",
              gap: "16px",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            {/* Left side Donut */}
            <div
              style={{
                width: "120px",
                height: "120px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <svg
                className="notranslate"
                {...({ translate: "no" } as any)}
                width="120"
                height="120"
                viewBox="0 0 36 36"
                style={{ transform: "rotate(-90deg)" }}
              >
                {/* Red - Free Plan */}
                <circle
                  cx="18"
                  cy="18"
                  r="15.915"
                  fill="transparent"
                  stroke="var(--color-danger)"
                  strokeWidth="4.2"
                  strokeDasharray={`${freePct} ${100 - freePct}`}
                  strokeDashoffset="0"
                />
                {/* Yellow - Basic Plan */}
                <circle
                  cx="18"
                  cy="18"
                  r="15.915"
                  fill="transparent"
                  stroke="var(--color-warning)"
                  strokeWidth="4.2"
                  strokeDasharray={`${basicPct} ${100 - basicPct}`}
                  strokeDashoffset={`-${freePct}`}
                />
                {/* Blue - Premium Plan */}
                <circle
                  cx="18"
                  cy="18"
                  r="15.915"
                  fill="transparent"
                  stroke="var(--color-primary)"
                  strokeWidth="4.2"
                  strokeDasharray={`${premiumPct} ${100 - premiumPct}`}
                  strokeDashoffset={`-${freePct + basicPct}`}
                />
              </svg>
            </div>

            {/* Right side Legends */}
            <div
              style={{
                flexGrow: 1,
                display: "flex",
                flexDirection: "column",
                gap: "12px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  fontSize: "13px",
                }}
              >
                <span
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    fontWeight: 500,
                  }}
                >
                  <span
                    style={{
                      width: "8px",
                      height: "8px",
                      borderRadius: "50%",
                      backgroundColor: "var(--color-primary)",
                      display: "inline-block",
                    }}
                  />
                  Premium ({premiumPct}%)
                </span>
                <span
                  style={{
                    fontWeight: 600,
                    paddingLeft: "14px",
                    color: "var(--text-secondary)",
                  }}
                >
                  {premiumCount} Salon
                </span>
              </div>

              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  fontSize: "13px",
                }}
              >
                <span
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    fontWeight: 500,
                  }}
                >
                  <span
                    style={{
                      width: "8px",
                      height: "8px",
                      borderRadius: "50%",
                      backgroundColor: "var(--color-warning)",
                      display: "inline-block",
                    }}
                  />
                  Basic ({basicPct}%)
                </span>
                <span
                  style={{
                    fontWeight: 600,
                    paddingLeft: "14px",
                    color: "var(--text-secondary)",
                  }}
                >
                  {basicCount} Salon
                </span>
              </div>

              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  fontSize: "13px",
                }}
              >
                <span
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    fontWeight: 500,
                  }}
                >
                  <span
                    style={{
                      width: "8px",
                      height: "8px",
                      borderRadius: "50%",
                      backgroundColor: "var(--color-danger)",
                      display: "inline-block",
                    }}
                  />
                  Free Trial ({freePct}%)
                </span>
                <span
                  style={{
                    fontWeight: 600,
                    paddingLeft: "14px",
                    color: "var(--text-secondary)",
                  }}
                >
                  {freeCount} Salon
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Log events and platform status */}
      <div
        style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px" }}
      >
        {/* Recent Audit Log events */}
        <div
          className="card"
          style={{ display: "flex", flexDirection: "column" }}
        >
          <h3
            className="card-title"
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              marginBottom: "16px",
            }}
          >
            <ShieldCheck size={18} color="var(--color-primary)" />
            Hoạt Động Gần Đây
          </h3>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "12px",
              flexGrow: 1,
            }}
          >
            {actions.map((action) => (
              <div
                key={action.id}
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: "12px",
                  paddingBottom: "12px",
                  borderBottom: "1px solid var(--border-color)",
                }}
              >
                <span
                  className="badge"
                  style={{
                    backgroundColor:
                      action.type === "Tenant"
                        ? "var(--color-primary-light)"
                        : action.type === "Billing"
                          ? "var(--color-success-light)"
                          : "var(--color-danger-light)",
                    color:
                      action.type === "Tenant"
                        ? "var(--color-primary)"
                        : action.type === "Billing"
                          ? "var(--color-success)"
                          : "var(--color-danger)",
                    fontSize: "10px",
                    fontWeight: 600,
                    width: "60px",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  {action.type}
                </span>
                <div style={{ flexGrow: 1 }}>
                  <p
                    style={{
                      fontSize: "13px",
                      color: "var(--text-primary)",
                      margin: "0 0 2px 0",
                      fontWeight: 500,
                    }}
                  >
                    {action.message}
                  </p>
                  <div
                    style={{
                      display: "flex",
                      gap: "12px",
                      fontSize: "11px",
                      color: "var(--text-muted)",
                    }}
                  >
                    <span>{action.time}</span>
                    <span>•</span>
                    <span>Thực hiện bởi: {action.user}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* System Health / API connection metrics */}
        <div
          className="card"
          style={{ display: "flex", flexDirection: "column" }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "16px",
            }}
          >
            <h3 className="card-title" style={{ margin: 0 }}>
              Trạng Thái Kết Nối API & Đối Tác
            </h3>
            <button
              onClick={fetchAllHealth}
              disabled={isAnyHealthLoading}
              style={{
                background: "none",
                border: "none",
                color: "var(--color-primary)",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "4px",
                fontSize: "12px",
                fontWeight: 600,
                padding: "4px 8px",
                borderRadius: "var(--radius-sm)",
                transition: "background-color 0.2s",
              }}
              onMouseEnter={(e) =>
                (e.currentTarget.style.backgroundColor =
                  "var(--color-primary-light)")
              }
              onMouseLeave={(e) =>
                (e.currentTarget.style.backgroundColor = "transparent")
              }
            >
              <RefreshCw
                size={12}
                className={isAnyHealthLoading ? "animate-spin" : ""}
              />{" "}
              Làm mới
            </button>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "16px",
              flexGrow: 1,
            }}
          >
            {(() => {
              const services = [
                {
                  key: "database",
                  name: "Database PostgreSQL (Supabase Connection)",
                  isDb: true,
                },
                { key: "twilio", name: "Twilio SMS Gateway API", isDb: false },
                {
                  key: "sendgrid",
                  name: "SendGrid Email API Service",
                  isDb: false,
                },
                {
                  key: "vnpay",
                  name: "VNPAY Payment IPN Gateway",
                  isDb: false,
                },
                {
                  key: "ai",
                  name: "DeepSeek AI Mapping API (Core Engine)",
                  isDb: false,
                },
              ];

              return services.map((srv) => {
                const item = health[srv.key];
                const metric = item.loading
                  ? {
                      text: "Đang kết nối...",
                      color: "var(--border-color)",
                      pct: 0,
                      isLoading: true,
                    }
                  : {
                      ...getMetricDetails(item.status, item.latency, srv.isDb),
                      isLoading: false,
                    };

                return (
                  <div key={srv.key}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        marginBottom: "6px",
                        fontSize: "13px",
                        alignItems: "center",
                      }}
                    >
                      <span
                        style={{
                          fontWeight: 500,
                          color: "var(--text-primary)",
                        }}
                      >
                        {srv.name}
                      </span>
                      {metric.isLoading ? (
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "6px",
                            color: "var(--text-muted)",
                            fontSize: "12px",
                          }}
                        >
                          <RefreshCw
                            size={11}
                            className="animate-spin"
                            style={{ color: "var(--color-primary)" }}
                          />{" "}
                          Đang kết nối...
                        </span>
                      ) : (
                        <span
                          style={{
                            color: metric.color,
                            fontWeight: 600,
                            fontSize: "12px",
                          }}
                        >
                          {metric.text}
                        </span>
                      )}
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
                          backgroundColor: metric.isLoading
                            ? "var(--color-primary-light)"
                            : metric.color,
                          borderRadius: "var(--radius-full)",
                          width: `${metric.pct}%`,
                          transition:
                            "width 0.8s cubic-bezier(0.4, 0, 0.2, 1), background-color 0.5s ease",
                        }}
                      />
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
