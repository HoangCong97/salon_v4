import React, { useEffect, useState } from "react";
import { User, KeyRound, Calendar, Clock } from "lucide-react";
import { formatDateVN } from "@salon/shared-utils";
import {
  API_BASE,
  adminFetch,
  getAdminProfile,
  getAdminToken,
  saveAdminSession,
} from "../utils/adminAuth";
import { Modal } from "./ui/Modal";
import { PasswordInput } from "./ui/PasswordInput";
import { ErrorBanner, SkeletonBox } from "./ui/StateViews";
import { showToast } from "./ToastContainer";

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

  const loadMe = () => {
    setLoadError(null);
    adminFetch(`${API_BASE}/super-admin/me`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data?.message || "Không tải được hồ sơ");
        setMe(data);
        setName(data.name);
      })
      .catch((err: unknown) => {
        setLoadError(err instanceof Error ? err.message : "Không tải được hồ sơ");
      });
  };

  useEffect(() => {
    loadMe();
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
      const token = getAdminToken();
      const profile = getAdminProfile();
      if (token && profile) saveAdminSession(token, { ...profile, name: data.name });
      onNameChanged(data.name);
      setNameMsg({ ok: true, text: "Đã lưu tên hiển thị" });
      showToast("Đã cập nhật tên hiển thị Super Admin.", "success");
    } catch (err: unknown) {
      setNameMsg({
        ok: false,
        text: err instanceof Error ? err.message : "Không lưu được tên hiển thị",
      });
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
      showToast("Đã đổi mật khẩu tài khoản Super Admin.", "success");
    } catch (err: unknown) {
      setPwMsg({
        ok: false,
        text: err instanceof Error ? err.message : "Không đổi được mật khẩu",
      });
    } finally {
      setSavingPw(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Hồ sơ Super Admin"
      subtitle="Quản lý thông tin hiển thị và bảo mật tài khoản"
      icon={<User size={18} />}
      size="md"
    >
      {loadError ? (
        <ErrorBanner message={loadError} onRetry={loadMe} />
      ) : !me ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <SkeletonBox height={72} borderRadius={10} />
          <SkeletonBox height={36} />
          <SkeletonBox height={36} />
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          {/* Tóm tắt tài khoản */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "14px",
              padding: "14px",
              borderRadius: "var(--radius-sm)",
              backgroundColor: "var(--bg-app)",
              border: "1px solid var(--border-color)",
            }}
          >
            <div
              style={{
                width: "44px",
                height: "44px",
                borderRadius: "50%",
                background: "linear-gradient(135deg, var(--color-primary) 0%, hsl(221, 83%, 42%) 100%)",
                color: "white",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 700,
                fontSize: "16px",
                flexShrink: 0,
              }}
            >
              {me.name.slice(0, 2).toUpperCase()}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: "14.5px", color: "var(--text-primary)" }}>
                {me.name}
              </div>
              <div style={{ fontSize: "12px", color: "var(--text-secondary)", marginTop: "2px" }}>
                Tên đăng nhập: <b style={{ fontFamily: "monospace" }}>{me.username}</b>
              </div>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "12px",
                  fontSize: "11.5px",
                  color: "var(--text-muted)",
                  marginTop: "6px",
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                  <Calendar size={12} /> Tạo: {formatDateVN(me.createdAt, false)}
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                  <Clock size={12} /> Đăng nhập gần nhất:{" "}
                  {me.lastLoginAt ? formatDateVN(me.lastLoginAt) : "—"}
                </span>
              </div>
            </div>
          </div>

          {/* Đổi tên hiển thị */}
          <form onSubmit={saveName}>
            <h4
              style={{
                margin: "0 0 10px",
                fontSize: "13px",
                fontWeight: 700,
                display: "flex",
                alignItems: "center",
                gap: "8px",
                color: "var(--text-primary)",
              }}
            >
              <User size={15} color="var(--color-primary)" /> Tên hiển thị
            </h4>
            <div className="form-group" style={{ marginBottom: "10px" }}>
              <label className="form-label">Tên hiển thị (ghi trong nhật ký hệ thống)</label>
              <input
                className="form-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={100}
              />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px" }}>
              <span
                style={{
                  fontSize: "12.5px",
                  color: nameMsg?.ok ? "var(--color-success)" : "var(--color-danger)",
                }}
              >
                {nameMsg?.text}
              </span>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={savingName || name.trim() === me.name}
              >
                {savingName ? "Đang lưu…" : "Lưu tên"}
              </button>
            </div>
          </form>

          {/* Đổi mật khẩu */}
          <form
            onSubmit={savePassword}
            style={{ borderTop: "1px solid var(--border-color)", paddingTop: "18px" }}
          >
            <h4
              style={{
                margin: "0 0 12px",
                fontSize: "13px",
                fontWeight: 700,
                display: "flex",
                alignItems: "center",
                gap: "8px",
                color: "var(--text-primary)",
              }}
            >
              <KeyRound size={15} color="var(--color-primary)" /> Đổi mật khẩu
            </h4>
            <div className="form-group" style={{ marginBottom: "12px" }}>
              <label className="form-label">Mật khẩu hiện tại</label>
              <PasswordInput
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
            </div>
            <div className="admin-form-grid-2" style={{ marginBottom: "12px" }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Mật khẩu mới</label>
                <PasswordInput
                  autoComplete="new-password"
                  placeholder="Tối thiểu 8 ký tự"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Nhập lại mật khẩu mới</label>
                <PasswordInput
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px" }}>
              <span
                style={{
                  fontSize: "12.5px",
                  color: pwMsg?.ok ? "var(--color-success)" : "var(--color-danger)",
                }}
              >
                {pwMsg?.text}
              </span>
              <button type="submit" className="btn btn-primary" disabled={savingPw}>
                {savingPw ? "Đang lưu…" : "Đổi mật khẩu"}
              </button>
            </div>
          </form>
        </div>
      )}
    </Modal>
  );
};

export default AdminProfileModal;
