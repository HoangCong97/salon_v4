import React, { useEffect, useState } from "react";
import { KeyRound, UserPlus } from "lucide-react";
import { API_BASE, adminFetch } from "../../../utils/adminAuth";

interface OwnerAccountInfo {
  exists: boolean;
  account: { id: string; name: string; loginId: string; status: string } | null;
  tenantRef: string | null;
  suggestedLoginId: string;
}

const STATUS_LABEL: Record<string, string> = {
  ACTIVE: "Hoạt động",
  SUSPENDED: "Tạm ngưng",
  INACTIVE: "Đã khóa",
};

/** Tài khoản đăng nhập của chủ salon: tạo mới (salon cũ chưa có) hoặc đặt lại mật khẩu */
export const OwnerAccountCard: React.FC<{ tenantId: string }> = ({ tenantId }) => {
  const [info, setInfo] = useState<OwnerAccountInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = async () => {
    setLoadError(null);
    try {
      const res = await adminFetch(`${API_BASE}/super-admin/tenants/${tenantId}/owner-account`);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.message || "Không tải được tài khoản chủ salon");
      setInfo(data);
      setLoginId(data.suggestedLoginId || "");
    } catch (e: any) {
      setLoadError(e.message);
    }
  };

  useEffect(() => {
    setInfo(null);
    setFormOpen(false);
    setMessage(null);
    load();
  }, [tenantId]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    if (password.length < 6) {
      setMessage({ ok: false, text: "Mật khẩu phải có ít nhất 6 ký tự" });
      return;
    }
    if (password !== confirm) {
      setMessage({ ok: false, text: "Mật khẩu nhập lại không khớp" });
      return;
    }
    setSaving(true);
    try {
      const res = await adminFetch(`${API_BASE}/super-admin/tenants/${tenantId}/owner-account`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, loginId: info?.exists ? undefined : loginId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.message || "Không lưu được");
      setMessage({
        ok: true,
        text: data.created
          ? `Đã tạo tài khoản. Đăng nhập: Cửa hàng "${data.tenantRef || ""}", ID "${data.account.loginId}" và mật khẩu vừa nhập.`
          : `Đã đặt lại mật khẩu cho tài khoản "${data.account.loginId}".`,
      });
      setPassword("");
      setConfirm("");
      setFormOpen(false);
      load();
    } catch (err: any) {
      setMessage({ ok: false, text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const labelStyle: React.CSSProperties = { color: "var(--text-muted)", fontSize: "10px" };
  const valueStyle: React.CSSProperties = { fontWeight: 600, color: "var(--text-primary)", fontSize: "13px" };

  return (
    <div
      className="card"
      style={{
        padding: "16px",
        display: "flex",
        flexDirection: "column",
        gap: "12px",
        backgroundColor: "var(--bg-app)",
        border: "1px solid var(--border-color)",
      }}
    >
      <h4
        style={{
          margin: 0,
          fontSize: "13px",
          fontWeight: 700,
          color: "var(--text-primary)",
          display: "flex",
          alignItems: "center",
          gap: "8px",
        }}
      >
        <KeyRound size={15} color="var(--color-primary)" />
        Tài khoản chủ salon
      </h4>

      {loadError ? (
        <div style={{ fontSize: "13px", color: "var(--color-danger)" }}>
          {loadError}{" "}
          <button type="button" className="btn btn-secondary" onClick={load} style={{ marginLeft: 8 }}>
            Thử lại
          </button>
        </div>
      ) : !info ? (
        <div style={{ fontSize: "13px", color: "var(--text-secondary)" }}>Đang tải…</div>
      ) : info.exists && info.account ? (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
          <div>
            <div style={labelStyle}>Cửa hàng (ô đăng nhập)</div>
            <div style={valueStyle}>{info.tenantRef || "—"}</div>
          </div>
          <div>
            <div style={labelStyle}>ID đăng nhập</div>
            <div style={valueStyle}>{info.account.loginId}</div>
          </div>
          <div>
            <div style={labelStyle}>Tên tài khoản</div>
            <div style={valueStyle}>{info.account.name}</div>
          </div>
          <div>
            <div style={labelStyle}>Trạng thái</div>
            <div style={valueStyle}>{STATUS_LABEL[info.account.status] || info.account.status}</div>
          </div>
        </div>
      ) : (
        <div
          style={{
            fontSize: "13px",
            color: "var(--color-warning)",
            lineHeight: 1.5,
          }}
        >
          Salon này <b>chưa có tài khoản chủ salon</b> nên chủ salon chưa đăng nhập được. Hãy tạo tài
          khoản bên dưới.
        </div>
      )}

      {message && (
        <div
          style={{
            fontSize: "12.5px",
            lineHeight: 1.5,
            color: message.ok ? "var(--color-success)" : "var(--color-danger)",
          }}
        >
          {message.text}
        </div>
      )}

      {info && !formOpen && (
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setMessage(null);
            setFormOpen(true);
          }}
          style={{ alignSelf: "flex-start", display: "flex", alignItems: "center", gap: "6px" }}
        >
          {info.exists ? <KeyRound size={14} /> : <UserPlus size={14} />}
          {info.exists ? "Đặt lại mật khẩu" : "Tạo tài khoản chủ salon"}
        </button>
      )}

      {info && formOpen && (
        <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          {!info.exists && (
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">ID đăng nhập</label>
              <input
                className="form-input"
                value={loginId}
                onChange={(e) => setLoginId(e.target.value)}
                placeholder="Mặc định là SĐT salon"
                required
              />
            </div>
          )}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Mật khẩu mới</label>
              <input
                type="password"
                className="form-input"
                autoComplete="new-password"
                placeholder="Tối thiểu 6 ký tự"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Nhập lại</label>
              <input
                type="password"
                className="form-input"
                autoComplete="new-password"
                placeholder="Nhập lại mật khẩu"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                required
              />
            </div>
          </div>
          <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setFormOpen(false);
                setPassword("");
                setConfirm("");
              }}
              disabled={saving}
            >
              Hủy
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? "Đang lưu…" : info.exists ? "Lưu mật khẩu" : "Tạo tài khoản"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
