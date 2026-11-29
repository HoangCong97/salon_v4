import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Terminal,
  Shield,
  Search,
  X,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { formatDateVN } from "@salon/shared-utils";
import { API_BASE, adminFetch } from "../utils/adminAuth";
import { CopyButton, EmptyState, ErrorBanner, SkeletonTableRows } from "../components/ui/StateViews";

interface AuditLog {
  id: string;
  timestamp: string;
  actor: string;
  role: string;
  action: string;
  ip: string;
  status: "SUCCESS" | "FAILED" | "WARN";
  path: string;
  tenantId: string | null;
  tenantName: string | null;
  payload: string;
}

const PAGE_SIZE = 50;

const STATUS_META: Record<
  AuditLog["status"],
  { label: string; badgeClass: string; Icon: LucideIcon }
> = {
  SUCCESS: { label: "Thành công", badgeClass: "badge-success", Icon: CheckCircle2 },
  WARN: { label: "Cảnh báo", badgeClass: "badge-warning", Icon: AlertTriangle },
  FAILED: { label: "Thất bại", badgeClass: "badge-danger", Icon: XCircle },
};

function formatPayloadSafe(raw: string): string {
  if (!raw) return "{}";
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

const Logs: React.FC = () => {
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [tenantId, setTenantId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [tenantOptions, setTenantOptions] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    adminFetch(`${API_BASE}/super-admin/tenants`)
      .then((res) => (res.ok ? res.json() : []))
      .then((list: { id: string; name: string }[]) =>
        setTenantOptions(list.map((t) => ({ id: t.id, name: t.name }))),
      )
      .catch(() => setTenantOptions([]));
  }, []);

  useEffect(() => {
    if (!selectedLog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedLog(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedLog]);

  const buildQuery = (cursor?: string) => {
    const q = new URLSearchParams({ limit: String(PAGE_SIZE) });
    if (search) q.set("search", search);
    if (status) q.set("status", status);
    if (tenantId) q.set("tenantId", tenantId);
    if (from) q.set("from", from);
    if (to) q.set("to", to);
    if (cursor) q.set("cursor", cursor);
    return q.toString();
  };

  const fetchLogs = async (cursor?: string) => {
    if (cursor) setLoadingMore(true);
    else setLoading(true);
    try {
      const res = await adminFetch(`${API_BASE}/super-admin/audit-logs?${buildQuery(cursor)}`);
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.message || `HTTP ${res.status}`);
      setLogs((prev) => (cursor ? [...prev, ...data.items] : data.items));
      setNextCursor(data.nextCursor);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Không tải được nhật ký hệ thống.");
      if (!cursor) setLogs([]);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    setSelectedLog(null);
    fetchLogs();
  }, [search, status, tenantId, from, to]);

  const clearFilters = () => {
    setSearchInput("");
    setSearch("");
    setStatus("");
    setTenantId("");
    setFrom("");
    setTo("");
    setSelectedLog(null);
  };

  const hasFilter = Boolean(searchInput || status || tenantId || from || to);

  return (
    <>
      <div className="animate-fade-in" style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
        {/* Filter Bar */}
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
                placeholder="Tìm người thực hiện, hành động, đường dẫn..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="form-input"
                style={{ paddingLeft: "35px", paddingRight: searchInput ? "32px" : "12px", fontSize: "13px" }}
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput("")}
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
              className="form-input"
              style={{ width: "190px", fontSize: "13px" }}
              value={tenantId}
              onChange={(e) => setTenantId(e.target.value)}
            >
              <option value="">Mọi salon</option>
              <option value="system">Chỉ hệ thống (không thuộc salon)</option>
              {tenantOptions.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>

            <select
              className="form-input"
              style={{ width: "150px", fontSize: "13px" }}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="">Mọi trạng thái</option>
              <option value="SUCCESS">Thành công</option>
              <option value="WARN">Cảnh báo</option>
              <option value="FAILED">Thất bại</option>
            </select>

            <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12.5px", color: "var(--text-secondary)" }}>
              Từ
              <input
                type="date"
                className="form-input"
                style={{ width: "145px", fontSize: "13px" }}
                value={from}
                max={to || undefined}
                onChange={(e) => setFrom(e.target.value)}
              />
            </label>

            <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12.5px", color: "var(--text-secondary)" }}>
              Đến
              <input
                type="date"
                className="form-input"
                style={{ width: "145px", fontSize: "13px" }}
                value={to}
                min={from || undefined}
                onChange={(e) => setTo(e.target.value)}
              />
            </label>

            {hasFilter && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={clearFilters}
                style={{ padding: "0 12px", fontSize: "13px" }}
              >
                <RotateCcw size={13} />
                Xóa lọc
              </button>
            )}
          </div>
        </div>

        {error && <ErrorBanner message={error} onRetry={() => fetchLogs()} />}

        {/* Table Card */}
        <div className="card" style={{ padding: "0", overflow: "hidden" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              padding: "14px 18px",
              borderBottom: "1px solid var(--border-color)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700, fontSize: "14.5px" }}>
              <Terminal size={17} color="var(--color-primary)" />
              Nhật Ký Hành Động Hệ Thống
            </div>
            <span style={{ fontSize: "12.5px", color: "var(--text-muted)" }}>
              Đang hiển thị <strong>{logs.length}</strong> bản ghi
            </span>
          </div>

          <div className="admin-table-wrap" style={{ border: "none", borderRadius: 0, boxShadow: "none" }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Thời Gian</th>
                  <th>Tác Nhân</th>
                  <th>Salon</th>
                  <th>Đường Dẫn API</th>
                  <th>Hành Động</th>
                  <th>Địa Chỉ IP</th>
                  <th>Trạng Thái</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <SkeletonTableRows rows={7} cols={7} />
                ) : logs.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ padding: 0 }}>
                      <EmptyState
                        icon={<Terminal size={22} />}
                        title="Chưa có nhật ký phù hợp"
                        description={
                          hasFilter
                            ? "Thử thay đổi bộ lọc thời gian hoặc từ khóa."
                            : "Các sự kiện bảo mật và thao tác quản trị sẽ được ghi lại tại đây."
                        }
                        action={
                          hasFilter ? (
                            <button type="button" className="btn btn-secondary" onClick={clearFilters}>
                              Xóa bộ lọc
                            </button>
                          ) : undefined
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => {
                    const meta = STATUS_META[log.status] ?? {
                      label: log.status,
                      badgeClass: "badge-info",
                      Icon: Shield,
                    };
                    const StatusIcon = meta.Icon;
                    const isSelected = selectedLog?.id === log.id;
                    return (
                      <tr
                        key={log.id}
                        onClick={() => setSelectedLog(log)}
                        style={{
                          cursor: "pointer",
                          backgroundColor: isSelected ? "hsl(221, 83%, 97%)" : undefined,
                        }}
                      >
                        <td style={{ fontSize: "12.5px", whiteSpace: "nowrap" }}>
                          {formatDateVN(log.timestamp)}
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{log.actor}</div>
                          <div style={{ fontSize: "11px", color: "var(--text-secondary)" }}>
                            {log.role}
                          </div>
                        </td>
                        <td
                          style={{
                            fontSize: "12.5px",
                            color: log.tenantName ? "var(--text-primary)" : "var(--text-muted)",
                          }}
                        >
                          {log.tenantName ?? "Hệ thống"}
                        </td>
                        <td>
                          <code
                            style={{
                              fontFamily: "monospace",
                              fontSize: "11.5px",
                              padding: "2px 6px",
                              borderRadius: "5px",
                              backgroundColor: "var(--bg-app)",
                              border: "1px solid var(--admin-border-subtle)",
                              color: "var(--text-secondary)",
                            }}
                          >
                            {log.path}
                          </code>
                        </td>
                        <td
                          style={{
                            maxWidth: "280px",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                          title={log.action}
                        >
                          {log.action}
                        </td>
                        <td style={{ fontFamily: "monospace", fontSize: "12px" }}>{log.ip}</td>
                        <td>
                          <span
                            className={`badge ${meta.badgeClass}`}
                            style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}
                          >
                            <StatusIcon size={12} />
                            {meta.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {nextCursor && (
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                padding: "14px",
                borderTop: "1px solid var(--border-color)",
              }}
            >
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => fetchLogs(nextCursor)}
                disabled={loadingMore}
              >
                {loadingMore ? "Đang tải thêm…" : "Tải thêm bản ghi"}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Slide-over Detail Drawer */}
      {selectedLog &&
        createPortal(
          <>
            <div className="admin-drawer-backdrop" onClick={() => setSelectedLog(null)} />
            <aside className="admin-drawer-panel" aria-label="Chi tiết nhật ký">
              <div
                style={{
                  padding: "18px 22px",
                  borderBottom: "1px solid var(--border-color)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexShrink: 0,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <Shield size={18} color="var(--color-primary)" />
                  <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700 }}>
                    Chi Tiết Nhật Ký API
                  </h3>
                </div>
                <button
                  type="button"
                  className="admin-icon-btn"
                  onClick={() => setSelectedLog(null)}
                  aria-label="Đóng"
                >
                  <X size={18} />
                </button>
              </div>

              <div
                style={{
                  padding: "20px 22px",
                  overflowY: "auto",
                  flex: 1,
                  display: "flex",
                  flexDirection: "column",
                  gap: "14px",
                  fontSize: "13px",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                  <div>
                    <div style={{ fontSize: "11px", color: "var(--text-muted)" }}>ID Log</div>
                    <div style={{ fontFamily: "monospace", fontWeight: 600 }}>{selectedLog.id}</div>
                  </div>
                  <CopyButton value={selectedLog.id} />
                </div>

                <div>
                  <div style={{ fontSize: "11px", color: "var(--text-muted)" }}>Thời gian</div>
                  <div style={{ fontWeight: 600 }}>{formatDateVN(selectedLog.timestamp)}</div>
                </div>

                <div>
                  <div style={{ fontSize: "11px", color: "var(--text-muted)" }}>Tác nhân</div>
                  <div style={{ fontWeight: 600 }}>
                    {selectedLog.actor} ({selectedLog.role})
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: "11px", color: "var(--text-muted)" }}>Salon</div>
                  <div style={{ fontWeight: 600 }}>{selectedLog.tenantName ?? "Hệ thống"}</div>
                </div>

                <div>
                  <div style={{ fontSize: "11px", color: "var(--text-muted)" }}>Hành động</div>
                  <div style={{ fontWeight: 600, lineHeight: 1.45 }}>{selectedLog.action}</div>
                </div>

                <div>
                  <div style={{ fontSize: "11px", color: "var(--text-muted)" }}>IP & Đường dẫn</div>
                  <div style={{ fontFamily: "monospace", fontSize: "12.5px", wordBreak: "break-all" }}>
                    {selectedLog.ip} · {selectedLog.path}
                  </div>
                </div>

                <div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginBottom: "8px",
                    }}
                  >
                    <span style={{ fontSize: "12px", fontWeight: 700, color: "var(--text-secondary)" }}>
                      Payload dữ liệu (Request JSON)
                    </span>
                    <CopyButton value={formatPayloadSafe(selectedLog.payload)} label="Sao chép JSON" />
                  </div>
                  <pre className="admin-code-block">{formatPayloadSafe(selectedLog.payload)}</pre>
                </div>
              </div>
            </aside>
          </>,
          document.body,
        )}
    </>
  );
};

export default Logs;
