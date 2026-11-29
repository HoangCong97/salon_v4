import React, { useEffect, useState } from "react";
import { KeyRound, UserPlus } from "lucide-react";
import { API_BASE, adminFetch } from "../../../utils/adminAuth";
import { PasswordInput } from "../../../components/ui/PasswordInput";
import { CopyButton, ErrorBanner, SkeletonBox } from "../../../components/ui/StateViews";

interface OwnerAccountInfo {
  exists: boolean;
  account: { id: string; name: string; loginId: string; status: string } | null;
  tenantRef: string | null;
  suggestedLoginId: string;
}

const STATUS_META: Record<string, { label: string; dot: string }> = {
  ACTIVE: { label: "Hoạt động", dot: "var(--color-success)" },
  SUSPENDED: { label: "Tạm ngưng", dot: "var(--color-warning)" },
  INACTIVE: { label: "Đã khóa", dot: "var(--color-danger)" },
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
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : "Không tải được tài khoản chủ salon");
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
          ? `Đã tạo tài khoản. Đăng nhập: Cửa hàng "${data.tenantRef || ""}", ID "${data.account.loginId}".`
          : `Đã đặt lại mật khẩu cho tài khoản "${data.account.loginId}".`,
      });
      setPassword("");
      setConfirm("");
      setFormOpen(false);
      load();
    } catch (err: unknown) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Không lưu được" });
    } finally {
      setSaving(false);
    }
  };

  const statusMeta = info?.account ? STATUS_META[info.account.status] : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
        <span
          style={{
            fontSize: "11px",
            fontWeight: 700,
            color: "var(--text-secondary)",
            textTransform: "uppercase",
            letterSpacing: "0.06em",
          }}
        >
          Tài khoản chủ salon
        </span>
        {info && info.exists && !formOpen && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setMessage(null);
              setFormOpen(true);
            }}
            style={{ height: "28px", padding: "0 10px", fontSize: "12px", gap: "5px" }}
          >
            <KeyRound size={12} />
            Đặt lại mật khẩu
          </button>
        )}
      </div>

      {loadError ? (
        <ErrorBanner message={loadError} onRetry={load} />
      ) : !info ? (
        <div className="admin-kv-list" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: "8px" }}>
          <SkeletonBox height={15} width="70%" />
          <SkeletonBox height={15} width="55%" />
        </div>
      ) : info.exists && info.account ? (
        <div className="admin-kv-list">
          <div className="admin-kv-row">
            <span className="admin-kv-label">Cửa hàng (ô đăng nhập)</span>
            <span className="admin-kv-value" style={{ fontFamily: "monospace" }}>
              <span>{info.tenantRef || "—"}</span>
              {info.tenantRef && <CopyButton value={info.tenantRef} variant="ghost" />}
            </span>
          </div>
          <div className="admin-kv-row">
            <span className="admin-kv-label">ID đăng nhập</span>
            <span className="admin-kv-value" style={{ fontFamily: "monospace" }}>
              <span>{info.account.loginId}</span>
              <CopyButton value={info.account.loginId} variant="ghost" />
            </span>
          </div>
          <div className="admin-kv-row">
            <span className="admin-kv-label">Tên tài khoản</span>
            <span className="admin-kv-value">{info.account.name}</span>
          </div>
          <div className="admin-kv-row">
            <span className="admin-kv-label">Trạng thái</span>
            <span className="admin-kv-value" style={{ gap: "6px" }}>
              <span
                style={{
                  width: "7px",
                  height: "7px",
                  borderRadius: "50%",
                  backgroundColor: statusMeta?.dot ?? "var(--text-muted)",
                  display: "inline-block",
                }}
              />
              <span>{statusMeta?.label ?? info.account.status}</span>
            </span>
          </div>
        </div>
      ) : (
        <div className="admin-alert warning" style={{ flexDirection: "column", gap: "10px" }}>
          <span>
            Salon này <b>chưa có tài khoản chủ salon</b> nên chủ salon chưa đăng nhập được.
          </span>
          {!formOpen && (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ height: "32px", fontSize: "12.5px", alignSelf: "flex-start" }}
              onClick={() => {
                setMessage(null);
                setFormOpen(true);
              }}
            >
              <UserPlus size={14} />
              Tạo tài khoản chủ salon
            </button>
          )}
        </div>
      )}

      {message && (
        <div className={`admin-alert ${message.ok ? "success" : "danger"}`}>{message.text}</div>
      )}

      {info && formOpen && (
        <form
          onSubmit={submit}
          style={{
            padding: "12px 14px",
            borderRadius: "var(--radius-sm)",
            border: "1px solid var(--border-color)",
            backgroundColor: "hsl(210, 40%, 98.5%)",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
          }}
        >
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
          <div className="admin-form-grid-2" style={{ gap: "10px" }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Mật khẩu mới</label>
              <PasswordInput
                autoComplete="new-password"
                placeholder="Tối thiểu 6 ký tự"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Nhập lại</label>
              <PasswordInput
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
              style={{ height: "32px", fontSize: "12.5px" }}
              onClick={() => {
                setFormOpen(false);
                setPassword("");
                setConfirm("");
              }}
              disabled={saving}
            >
              Hủy
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              style={{ height: "32px", fontSize: "12.5px" }}
              disabled={saving}
            >
              {saving ? "Đang lưu…" : info.exists ? "Lưu mật khẩu" : "Tạo tài khoản"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
