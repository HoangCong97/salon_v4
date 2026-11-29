import React, { useEffect, useState } from "react";
import {
  Terminal,
  Shield,
  CheckCircle,
  AlertTriangle,
  Info,
  Calendar,
  Search,
} from "lucide-react";
import { formatDateVN } from "@salon/shared-utils";
import { API_BASE, adminFetch } from "../utils/adminAuth";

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

const Logs: React.FC = () => {
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Bộ lọc gửi lên server (không lọc trên trình duyệt nữa)
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [tenantId, setTenantId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [tenantOptions, setTenantOptions] = useState<{ id: string; name: string }[]>([]);

  // Gõ xong 400ms mới tìm, tránh gọi API mỗi phím
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    adminFetch(`${API_BASE}/super-admin/tenants`)
      .then((res) => (res.ok ? res.json() : []))
      .then((list) => setTenantOptions(list.map((t: any) => ({ id: t.id, name: t.name }))))
      .catch(() => setTenantOptions([]));
  }, []);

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
    } catch (err: any) {
      setError(err?.message || "Không tải được nhật ký hệ thống.");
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
  const hasFilter = !!(searchInput || status || tenantId || from || to);
  const filteredLogs = logs;

  return (
    <div
      className="animate-fade-in"
      style={{ display: "flex", flexDirection: "column", gap: "20px" }}
    >
      {/* Bộ lọc nhật ký */}
      <div className="card" style={{ padding: "14px 16px", display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
        <div style={{ position: "relative", width: "300px" }}>
          <Search
            size={16}
            style={{
              position: "absolute",
              left: "10px",
              top: "50%",
              transform: "translateY(-50%)",
              color: "var(--text-muted)",
            }}
          />
          <input
            type="text"
            placeholder="Tìm theo người thực hiện, hành động, đường dẫn..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="form-input"
            style={{ paddingLeft: "32px", fontSize: "13px" }}
          />
        </div>
        <select className="form-input" style={{ width: "200px", fontSize: "13px" }} value={tenantId} onChange={(e) => setTenantId(e.target.value)}>
          <option value="">Mọi salon</option>
          <option value="system">Chỉ hệ thống (không thuộc salon)</option>
          {tenantOptions.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <select className="form-input" style={{ width: "150px", fontSize: "13px" }} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Mọi trạng thái</option>
          <option value="SUCCESS">Thành công</option>
          <option value="WARN">Cảnh báo</option>
          <option value="FAILED">Thất bại</option>
        </select>
        <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "13px", color: "var(--text-secondary)" }}>
          Từ
          <input type="date" className="form-input" style={{ width: "150px", fontSize: "13px" }} value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "13px", color: "var(--text-secondary)" }}>
          Đến
          <input type="date" className="form-input" style={{ width: "150px", fontSize: "13px" }} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
        </label>
        <button className="btn btn-secondary" onClick={clearFilters} disabled={!hasFilter} style={{ padding: "8px 16px" }}>
          Xóa lọc
        </button>
      </div>

      {/* Grid: 2 columns if log is selected, otherwise 1 column */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: selectedLog ? "2fr 1.2fr" : "1fr",
          gap: "20px",
          transition: "all 0.2s ease",
        }}
      >
        {/* Audit logs table */}
        <div
          className="card"
          style={{
            display: "flex",
            flexDirection: "column",
            padding: "12px",
            overflow: "hidden",
          }}
        >
          <h3
            className="card-title"
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              padding: "8px 12px",
              margin: 0,
            }}
          >
            <Terminal size={18} color="var(--color-primary)" />
            Nhật Ký Hành Động Hệ Thống
          </h3>

          <div
            className="data-table-container"
            style={{ border: "none", boxShadow: "none" }}
          >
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
                {filteredLogs.map((log) => (
                  <tr
                    key={log.id}
                    onClick={() => setSelectedLog(log)}
                    style={{
                      cursor: "pointer",
                      backgroundColor:
                        selectedLog?.id === log.id
                          ? "hsl(210, 40%, 95%)"
                          : "transparent",
                    }}
                  >
                    <td style={{ fontSize: "12px", whiteSpace: "nowrap" }}>
                      {formatDateVN(log.timestamp)}
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{log.actor}</div>
                      <div
                        style={{
                          fontSize: "11px",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {log.role}
                      </div>
                    </td>
                    <td style={{ fontSize: "12px", color: log.tenantName ? "var(--text-primary)" : "var(--text-muted)" }}>
                      {log.tenantName ?? "Hệ thống"}
                    </td>
                    <td
                      style={{
                        fontFamily: "monospace",
                        fontSize: "12px",
                        color: "var(--text-secondary)",
                      }}
                    >
                      {log.path}
                    </td>
                    <td
                      style={{
                        maxWidth: "250px",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {log.action}
                    </td>
                    <td style={{ fontFamily: "monospace", fontSize: "12px" }}>
                      {log.ip}
                    </td>
                    <td>
                      <span
                        className="badge"
                        style={{
                          backgroundColor:
                            log.status === "SUCCESS"
                              ? "var(--color-success-light)"
                              : log.status === "FAILED"
                                ? "var(--color-danger-light)"
                                : "var(--color-warning-light)",
                          color:
                            log.status === "SUCCESS"
                              ? "var(--color-success)"
                              : log.status === "FAILED"
                                ? "var(--color-danger)"
                                : "var(--color-warning)",
                        }}
                      >
                        {log.status}
                      </span>
                    </td>
                  </tr>
                ))}
                {filteredLogs.length === 0 && (
                  <tr>
                    <td
                      colSpan={7}
                      style={{
                        textAlign: "center",
                        padding: "32px",
                        color: error
                          ? "var(--color-danger)"
                          : "var(--text-secondary)",
                      }}
                    >
                      {loading
                        ? "Đang tải nhật ký..."
                        : error || "Chưa có dữ liệu"}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {error && logs.length > 0 && (
            <div style={{ color: "var(--color-danger)", fontSize: "13px", padding: "8px 12px" }}>{error}</div>
          )}
          {nextCursor && (
            <button
              className="btn btn-secondary"
              style={{ alignSelf: "center", margin: "12px 0 4px" }}
              onClick={() => fetchLogs(nextCursor)}
              disabled={loadingMore}
            >
              {loadingMore ? "Đang tải…" : "Tải thêm"}
            </button>
          )}
        </div>

        {/* Selected Log JSON detail view card panel */}
        {selectedLog && (
          <div
            className="card animate-fade-in"
            style={{
              display: "flex",
              flexDirection: "column",
              height: "fit-content",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                borderBottom: "1px solid var(--border-color)",
                paddingBottom: "12px",
                marginBottom: "16px",
              }}
            >
              <div
                style={{ display: "flex", alignItems: "center", gap: "8px" }}
              >
                <Shield size={18} color="var(--color-primary)" />
                <h4 style={{ margin: 0, fontSize: "14px", fontWeight: 600 }}>
                  Chi Tiết Giao Dịch API
                </h4>
              </div>
              <button
                onClick={() => setSelectedLog(null)}
                style={{
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  fontSize: "12px",
                  color: "var(--text-secondary)",
                  fontWeight: 500,
                }}
              >
                Đóng
              </button>
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "12px",
                fontSize: "13px",
              }}
            >
              <div>
                <strong style={{ color: "var(--text-secondary)" }}>
                  ID Log:
                </strong>
                <span style={{ fontFamily: "monospace", marginLeft: "8px" }}>
                  {selectedLog.id}
                </span>
              </div>
              <div>
                <strong style={{ color: "var(--text-secondary)" }}>
                  Tác nhân:
                </strong>
                <span style={{ marginLeft: "8px" }}>
                  {selectedLog.actor} ({selectedLog.role})
                </span>
              </div>
              <div>
                <strong style={{ color: "var(--text-secondary)" }}>Salon:</strong>
                <span style={{ marginLeft: "8px" }}>{selectedLog.tenantName ?? "Hệ thống"}</span>
              </div>
              <div>
                <strong style={{ color: "var(--text-secondary)" }}>
                  IP & Giao thức:
                </strong>
                <span style={{ fontFamily: "monospace", marginLeft: "8px" }}>
                  {selectedLog.ip} - {selectedLog.path}
                </span>
              </div>

              {/* Code JSON box block */}
              <div style={{ marginTop: "10px" }}>
                <strong
                  style={{
                    color: "var(--text-secondary)",
                    display: "block",
                    marginBottom: "6px",
                  }}
                >
                  Payload dữ liệu gửi lên (Request JSON):
                </strong>
                <pre
                  style={{
                    backgroundColor: "hsl(215, 25%, 12%)",
                    color: "hsl(142, 71%, 75%)",
                    padding: "12px",
                    borderRadius: "var(--radius-sm)",
                    fontFamily: "monospace",
                    fontSize: "11px",
                    overflowX: "auto",
                    margin: 0,
                  }}
                >
                  {JSON.stringify(JSON.parse(selectedLog.payload), null, 2)}
                </pre>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default Logs;
