import React, { useState } from "react";
import { AlertCircle, Lock, RefreshCw, Scissors, ShieldCheck, User } from "lucide-react";
import { API_BASE, AdminProfile, saveAdminSession } from "../utils/adminAuth";
import { PasswordInput } from "../components/ui/PasswordInput";

interface LoginProps {
  onLoggedIn: (profile: AdminProfile) => void;
}

const Login: React.FC<LoginProps> = ({ onLoggedIn }) => {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/auth/admin/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Đăng nhập thất bại");
      saveAdminSession(data.accessToken, data.admin);
      onLoggedIn(data.admin);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đăng nhập thất bại");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "20px",
        background:
          "radial-gradient(circle at 20% 20%, hsl(221, 83%, 94%) 0%, transparent 45%), radial-gradient(circle at 80% 80%, hsl(210, 60%, 93%) 0%, transparent 45%), var(--bg-app)",
      }}
    >
      <div
        className="card animate-fade-in"
        style={{
          width: "100%",
          maxWidth: "410px",
          padding: "32px 28px",
          boxShadow: "var(--admin-shadow-float)",
          borderRadius: "var(--radius-md)",
        }}
      >
        {/* Brand Header */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            textAlign: "center",
            marginBottom: "26px",
          }}
        >
          <div
            style={{
              width: "48px",
              height: "48px",
              borderRadius: "14px",
              background: "linear-gradient(135deg, var(--color-primary) 0%, hsl(221, 83%, 42%) 100%)",
              color: "white",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 8px 20px rgba(37, 99, 235, 0.28)",
              marginBottom: "14px",
            }}
          >
            <Scissors size={24} />
          </div>
          <div style={{ fontSize: "19px", fontWeight: 800, color: "var(--text-primary)" }}>
            SALON<span style={{ color: "var(--color-primary)" }}>SaaS</span>
          </div>
          <div
            style={{
              fontSize: "12.5px",
              color: "var(--text-secondary)",
              marginTop: "4px",
              display: "inline-flex",
              alignItems: "center",
              gap: "5px",
            }}
          >
            <ShieldCheck size={14} color="var(--color-primary)" />
            Cổng quản trị hệ thống (Super Admin)
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          style={{ display: "flex", flexDirection: "column", gap: "16px" }}
        >
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Tên đăng nhập</label>
            <div style={{ position: "relative" }}>
              <User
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
                className="form-input"
                style={{ paddingLeft: "36px", height: "40px" }}
                autoComplete="username"
                placeholder="Nhập tên đăng nhập admin"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Mật khẩu</label>
            <div style={{ position: "relative" }}>
              <Lock
                size={15}
                style={{
                  position: "absolute",
                  left: "12px",
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: "var(--text-muted)",
                  pointerEvents: "none",
                  zIndex: 1,
                }}
              />
              <PasswordInput
                style={{ paddingLeft: "36px", height: "40px" }}
                autoComplete="current-password"
                placeholder="Nhập mật khẩu"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          </div>

          {error && (
            <div className="admin-alert danger" role="alert">
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: "2px" }} />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary"
            disabled={loading}
            style={{ height: "42px", fontWeight: 600, fontSize: "14px", marginTop: "4px" }}
          >
            {loading ? (
              <>
                <RefreshCw size={15} className="animate-spin" />
                Đang đăng nhập...
              </>
            ) : (
              "Đăng nhập"
            )}
          </button>
        </form>

        <p
          style={{
            margin: "20px 0 0",
            textAlign: "center",
            fontSize: "11.5px",
            color: "var(--text-muted)",
          }}
        >
          Khu vực quản trị nội bộ · Mọi thao tác được ghi nhận vào nhật ký
        </p>
      </div>
    </div>
  );
};

export default Login;
