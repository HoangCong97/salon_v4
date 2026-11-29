import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X, User, KeyRound } from "lucide-react";
import { formatDateVN } from "@salon/shared-utils";
import {
  API_BASE,
  adminFetch,
  getAdminProfile,
  getAdminToken,
  saveAdminSession,
} from "../utils/adminAuth";

interface MeData {
  id: string;
  username: string;
  name: string;
  lastLoginAt: string | null;
  createdAt: string;
}

/** Hồ sơ Super Admin đang đăng nhập: đổi tên hiển thị và đổi mật khẩu */
const AdminProfileModal: React.FC<{ onClose: () => void; onNameChanged: (name: string) => void }> = ({
  onClose,
  onNameChanged,
}) => {
  const [me, setMe] = useState<MeData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [nameMsg, setNameMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPw, setSavingPw] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    adminFetch(`${API_BASE}/super-admin/me`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data?.message || "Không tải được hồ sơ");
        setMe(data);
        setName(data.name);
      })
      .catch((e) => setLoadError(e.message));
  }, []);

  const saveName = async (e: React.FormEvent) => {
    e.preventDefault();
    setNameMsg(null);
    setSavingName(true);
    try {
      const res = await adminFetch(`${API_BASE}/super-admin/me`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.message || "Không lưu được");
      setMe(data);
      // Cập nhật hồ sơ trong phiên để Topbar hiện tên mới ngay
      const token = getAdminToken();
      const profile = getAdminProfile();
      if (token && profile) saveAdminSession(token, { ...profile, name: data.name });
      onNameChanged(data.name);
      setNameMsg({ ok: true, text: "Đã lưu tên hiển thị" });
    } catch (err: any) {
      setNameMsg({ ok: false, text: err.message });
    } finally {
      setSavingName(false);
    }
  };

  const savePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    if (newPassword.length < 8) {
      setPwMsg({ ok: false, text: "Mật khẩu mới phải có ít nhất 8 ký tự" });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwMsg({ ok: false, text: "Mật khẩu nhập lại không khớp" });
      return;
    }
    setSavingPw(true);
    try {
      const res = await adminFetch(`${API_BASE}/super-admin/me/password`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.message || "Không đổi được mật khẩu");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPwMsg({ ok: true, text: "Đã đổi mật khẩu. Lần đăng nhập sau dùng mật khẩu mới." });
    } catch (err: any) {
      setPwMsg({ ok: false, text: err.message });
    } finally {
      setSavingPw(false);
    }
  };

  const sectionTitle: React.CSSProperties = {
    margin: "0 0 10px",
    fontSize: "13px",
    fontWeight: 700,
    display: "flex",
    alignItems: "center",
    gap: "8px",
    color: "var(--text-primary)",
  };
  const msgStyle = (ok: boolean): React.CSSProperties => ({
    fontSize: "12.5px",
    color: ok ? "var(--color-success)" : "var(--color-danger)",
  });

  return createPortal(
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(15, 23, 42, 0.4)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 120,
      }}
    >
      <div
        className="card animate-fade-in"
        onClick={(e) => e.stopPropagation()}
        style={{ width: "460px", maxWidth: "calc(100vw - 32px)", padding: "24px", maxHeight: "90vh", overflowY: "auto" }}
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
          <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>Hồ sơ Super Admin</h3>
          <button
            onClick={onClose}
            style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-secondary)" }}
          >
            <X size={20} />
          </button>
        </div>

        {loadError ? (
          <div style={{ color: "var(--color-danger)", fontSize: "13px" }}>{loadError}</div>
        ) : !me ? (
          <div style={{ color: "var(--text-secondary)", fontSize: "13px" }}>Đang tải…</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
            <form onSubmit={saveName}>
              <h4 style={sectionTitle}>
                <User size={15} color="var(--color-primary)" /> Thông tin tài khoản
              </h4>
              <div style={{ fontSize: "13px", color: "var(--text-secondary)", marginBottom: "10px", lineHeight: 1.6 }}>
                Tên đăng nhập: <b style={{ color: "var(--text-primary)" }}>{me.username}</b>
                <br />
                Đăng nhập gần nhất: {me.lastLoginAt ? formatDateVN(me.lastLoginAt) : "—"}
              </div>
              <div className="form-group" style={{ marginBottom: "10px" }}>
                <label className="form-label">Tên hiển thị (ghi trong nhật ký hệ thống)</label>
                <input className="form-input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px" }}>
                <span style={nameMsg ? msgStyle(nameMsg.ok) : undefined}>{nameMsg?.text}</span>
                <button type="submit" className="btn btn-primary" disabled={savingName || name.trim() === me.name}>
                  {savingName ? "Đang lưu…" : "Lưu tên"}
                </button>
              </div>
            </form>

            <form onSubmit={savePassword} style={{ borderTop: "1px solid var(--border-color)", paddingTop: "16px" }}>
              <h4 style={sectionTitle}>
                <KeyRound size={15} color="var(--color-primary)" /> Đổi mật khẩu
              </h4>
              <div className="form-group" style={{ marginBottom: "10px" }}>
                <label className="form-label">Mật khẩu hiện tại</label>
                <input
                  type="password"
                  className="form-input"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "10px" }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Mật khẩu mới</label>
                  <input
                    type="password"
                    className="form-input"
                    autoComplete="new-password"
                    placeholder="Tối thiểu 8 ký tự"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Nhập lại</label>
                  <input
                    type="password"
                    className="form-input"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                </div>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px" }}>
                <span style={pwMsg ? msgStyle(pwMsg.ok) : undefined}>{pwMsg?.text}</span>
                <button type="submit" className="btn btn-primary" disabled={savingPw}>
                  {savingPw ? "Đang lưu…" : "Đổi mật khẩu"}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};

export default AdminProfileModal;
