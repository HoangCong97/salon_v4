import React, { useEffect, useState } from "react";
import {
  ShieldCheck,
  Mail,
  MessageSquare,
  CreditCard,
  Save,
  RefreshCw,
  CheckCircle2,
  Landmark,
  AlertCircle,
  type LucideIcon,
} from "lucide-react";
import { API_BASE, adminFetch } from "../utils/adminAuth";
import { PasswordInput } from "../components/ui/PasswordInput";
import { ErrorBanner, SkeletonBox } from "../components/ui/StateViews";
import { showToast } from "../components/ToastContainer";

type SettingTab = "bank" | "sms" | "email" | "payment";

const SettingsPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<SettingTab>("bank");
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<"idle" | "success" | "failed">("idle");
  const [saveError, setSaveError] = useState<string | null>(null);

  const [smsConfig, setSmsConfig] = useState({
    provider: "Twilio",
    sid: "",
    token: "",
    sender: "",
  });
  const [emailConfig, setEmailConfig] = useState({
    provider: "SendGrid",
    apiKey: "",
    senderEmail: "",
    senderName: "",
  });
  const [paymentConfig, setPaymentConfig] = useState({
    gateway: "VNPAY",
    tmnCode: "",
    hashSecret: "",
    redirectUrl: "",
  });
  const [bankConfig, setBankConfig] = useState({
    bankId: "",
    bankName: "",
    accountNumber: "",
    accountName: "",
  });

  const fetchSettings = async () => {
    try {
      setInitialLoading(true);
      setLoadError(null);
      const res = await adminFetch(`${API_BASE}/super-admin/settings`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data.sms) setSmsConfig((prev) => ({ ...prev, ...data.sms }));
      if (data.email) setEmailConfig((prev) => ({ ...prev, ...data.email }));
      if (data.payment) setPaymentConfig((prev) => ({ ...prev, ...data.payment }));
      if (data.bank) setBankConfig((prev) => ({ ...prev, ...data.bank }));
    } catch {
      setLoadError("Không tải được cấu hình hệ thống.");
    } finally {
      setInitialLoading(false);
    }
  };

  useEffect(() => {
    fetchSettings();
  }, []);

  const HEALTH_ENDPOINTS: Partial<Record<SettingTab, string>> = {
    sms: "twilio",
    email: "sendgrid",
    payment: "vnpay",
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setConnectionStatus("idle");
    try {
      const res = await adminFetch(
        `${API_BASE}/super-admin/dashboard/health/${HEALTH_ENDPOINTS[activeTab]}`,
      );
      const data = await res.json();
      setConnectionStatus(data.status === "UP" ? "success" : "failed");
    } catch {
      setConnectionStatus("failed");
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    setConnectionStatus("idle");
    setSaveError(null);
    setSaving(true);
    const body =
      activeTab === "sms"
        ? smsConfig
        : activeTab === "email"
          ? emailConfig
          : activeTab === "payment"
            ? paymentConfig
            : bankConfig;
    try {
      const res = await adminFetch(`${API_BASE}/super-admin/settings/${activeTab}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const saved = await res.json();
      if (activeTab === "sms") setSmsConfig((prev) => ({ ...prev, ...saved }));
      if (activeTab === "email") setEmailConfig((prev) => ({ ...prev, ...saved }));
      if (activeTab === "payment") setPaymentConfig((prev) => ({ ...prev, ...saved }));
      if (activeTab === "bank") setBankConfig((prev) => ({ ...prev, ...saved }));
      showToast("Đã lưu cấu hình hệ thống thành công.", "success");
    } catch {
      setSaveError("Lưu cấu hình thất bại. Vui lòng thử lại.");
    } finally {
      setSaving(false);
    }
  };

  const tabs: { id: SettingTab; label: string; icon: LucideIcon; activeBadge?: string }[] = [
    { id: "bank", label: "Tài khoản nhận tiền gói", icon: Landmark, activeBadge: "Đang dùng" },
    { id: "sms", label: "SMS Brandname", icon: MessageSquare },
    { id: "email", label: "Email Service", icon: Mail },
    { id: "payment", label: "Cổng VNPAY", icon: CreditCard },
  ];

  return (
    <div className="animate-fade-in" style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
      <div className="admin-alert info">
        <ShieldCheck size={20} style={{ flexShrink: 0, marginTop: "1px" }} />
        <div>
          <strong>Lưu ý cấu hình:</strong> Tài khoản ngân hàng nhận tiền gói được hiển thị trực tiếp
          cho salon khi thanh toán kèm mã VietQR. Mọi thay đổi cấu hình đều được ghi vào nhật ký hệ
          thống.
        </div>
      </div>

      {loadError && <ErrorBanner message={loadError} onRetry={fetchSettings} />}

      {/* Pill Tabs */}
      <div className="admin-pill-tabs" style={{ alignSelf: "flex-start" }}>
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              className={`admin-pill-tab ${isActive ? "active" : ""}`}
              onClick={() => {
                setActiveTab(tab.id);
                setConnectionStatus("idle");
                setSaveError(null);
              }}
            >
              <Icon size={15} />
              <span>{tab.label}</span>
              {tab.activeBadge ? (
                <span className="badge badge-success" style={{ fontSize: "10.5px", padding: "1px 7px" }}>
                  {tab.activeBadge}
                </span>
              ) : (
                <span
                  className="badge"
                  style={{
                    fontSize: "10.5px",
                    padding: "1px 7px",
                    backgroundColor: "hsl(210, 20%, 90%)",
                    color: "var(--text-muted)",
                  }}
                >
                  Chưa tích hợp
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Main Content Card */}
      <div className="card" style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
        {initialLoading ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            <SkeletonBox width="35%" height={20} />
            <div className="admin-form-grid-2">
              <SkeletonBox height={44} />
              <SkeletonBox height={44} />
              <SkeletonBox height={44} />
              <SkeletonBox height={44} />
            </div>
          </div>
        ) : (
          <>
            {activeTab === "bank" && (
              <div className="admin-grid-2-1" style={{ alignItems: "start" }}>
                <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                  <div>
                    <h4 style={{ margin: 0, fontSize: "15.5px", fontWeight: 700 }}>
                      Tài khoản ngân hàng nhận tiền mua gói SaaS
                    </h4>
                    <p style={{ margin: "4px 0 0", fontSize: "13px", color: "var(--text-secondary)" }}>
                      Hiển thị cho salon khi thanh toán gói dịch vụ (kèm mã VietQR).
                    </p>
                  </div>

                  <div className="admin-form-grid-2">
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">
                        Mã ngân hàng VietQR (vd: vietinbank, MB, VCB)
                      </label>
                      <input
                        type="text"
                        className="form-input"
                        value={bankConfig.bankId}
                        onChange={(e) => setBankConfig({ ...bankConfig, bankId: e.target.value })}
                      />
                    </div>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Tên ngân hàng hiển thị</label>
                      <input
                        type="text"
                        className="form-input"
                        value={bankConfig.bankName}
                        onChange={(e) => setBankConfig({ ...bankConfig, bankName: e.target.value })}
                      />
                    </div>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Số tài khoản</label>
                      <input
                        type="text"
                        className="form-input"
                        value={bankConfig.accountNumber}
                        onChange={(e) =>
                          setBankConfig({ ...bankConfig, accountNumber: e.target.value })
                        }
                      />
                    </div>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Chủ tài khoản (không dấu, viết hoa)</label>
                      <input
                        type="text"
                        className="form-input"
                        value={bankConfig.accountName}
                        onChange={(e) =>
                          setBankConfig({
                            ...bankConfig,
                            accountName: e.target.value.toUpperCase(),
                          })
                        }
                      />
                    </div>
                  </div>
                </div>

                {/* Live Preview Card */}
                <div
                  style={{
                    padding: "18px",
                    borderRadius: "var(--radius-md)",
                    background:
                      "linear-gradient(135deg, hsl(222, 32%, 16%) 0%, hsl(221, 55%, 24%) 100%)",
                    color: "white",
                    display: "flex",
                    flexDirection: "column",
                    gap: "12px",
                    boxShadow: "var(--shadow-md)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.08em", opacity: 0.7 }}>
                      Xem trước hiển thị VietQR
                    </span>
                    <Landmark size={17} style={{ opacity: 0.85 }} />
                  </div>
                  <div style={{ fontSize: "15px", fontWeight: 700 }}>
                    {bankConfig.bankName || "Chưa nhập tên ngân hàng"}
                    {bankConfig.bankId ? ` (${bankConfig.bankId})` : ""}
                  </div>
                  <div style={{ fontFamily: "monospace", fontSize: "19px", fontWeight: 700, letterSpacing: "1px" }}>
                    {bankConfig.accountNumber || "•••• •••• ••••"}
                  </div>
                  <div style={{ fontSize: "12.5px", opacity: 0.9 }}>
                    Chủ TK: <strong>{bankConfig.accountName || "CHƯA CÓ TÊN"}</strong>
                  </div>
                </div>
              </div>
            )}

            {activeTab === "sms" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                <h4 style={{ margin: 0, fontSize: "15.5px", fontWeight: 700 }}>
                  Twilio SMS Gateway Configuration
                </h4>
                <div className="admin-form-grid-2">
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Tên nhà cung cấp</label>
                    <input type="text" className="form-input" value={smsConfig.provider} disabled />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Twilio Account SID</label>
                    <input
                      type="text"
                      className="form-input"
                      value={smsConfig.sid}
                      onChange={(e) => setSmsConfig({ ...smsConfig, sid: e.target.value })}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Twilio Auth Token</label>
                    <PasswordInput
                      value={smsConfig.token}
                      onChange={(e) => setSmsConfig({ ...smsConfig, token: e.target.value })}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Twilio Sender Number (Brandname / Phone)</label>
                    <input
                      type="text"
                      className="form-input"
                      value={smsConfig.sender}
                      onChange={(e) => setSmsConfig({ ...smsConfig, sender: e.target.value })}
                    />
                  </div>
                </div>
              </div>
            )}

            {activeTab === "email" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                <h4 style={{ margin: 0, fontSize: "15.5px", fontWeight: 700 }}>
                  SendGrid Email API Configuration
                </h4>
                <div className="admin-form-grid-2">
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Nhà cung cấp dịch vụ</label>
                    <input type="text" className="form-input" value={emailConfig.provider} disabled />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">SendGrid API Key</label>
                    <PasswordInput
                      value={emailConfig.apiKey}
                      onChange={(e) => setEmailConfig({ ...emailConfig, apiKey: e.target.value })}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Email người gửi mặc định</label>
                    <input
                      type="email"
                      className="form-input"
                      value={emailConfig.senderEmail}
                      onChange={(e) =>
                        setEmailConfig({ ...emailConfig, senderEmail: e.target.value })
                      }
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Tên người gửi hiển thị</label>
                    <input
                      type="text"
                      className="form-input"
                      value={emailConfig.senderName}
                      onChange={(e) =>
                        setEmailConfig({ ...emailConfig, senderName: e.target.value })
                      }
                    />
                  </div>
                </div>
              </div>
            )}

            {activeTab === "payment" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                <h4 style={{ margin: 0, fontSize: "15.5px", fontWeight: 700 }}>
                  Cổng Thanh Toán VNPAY IPN Integration
                </h4>
                <div className="admin-form-grid-2">
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Cổng thanh toán</label>
                    <input type="text" className="form-input" value={paymentConfig.gateway} disabled />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">VNPAY TmnCode (Mã cửa hàng)</label>
                    <input
                      type="text"
                      className="form-input"
                      value={paymentConfig.tmnCode}
                      onChange={(e) =>
                        setPaymentConfig({ ...paymentConfig, tmnCode: e.target.value })
                      }
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">VNPAY Hash Secret Key</label>
                    <PasswordInput
                      value={paymentConfig.hashSecret}
                      onChange={(e) =>
                        setPaymentConfig({ ...paymentConfig, hashSecret: e.target.value })
                      }
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">IPN Callback URL</label>
                    <input
                      type="text"
                      className="form-input"
                      value={paymentConfig.redirectUrl}
                      onChange={(e) =>
                        setPaymentConfig({ ...paymentConfig, redirectUrl: e.target.value })
                      }
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Footer actions */}
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "12px",
                borderTop: "1px solid var(--border-color)",
                paddingTop: "16px",
              }}
            >
              <div>
                {testing && (
                  <span
                    style={{
                      fontSize: "13px",
                      color: "var(--text-secondary)",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                    }}
                  >
                    <RefreshCw size={14} className="animate-spin" />
                    Đang kiểm tra kết nối...
                  </span>
                )}
                {connectionStatus === "success" && (
                  <span
                    style={{
                      fontSize: "13px",
                      color: "var(--color-success)",
                      fontWeight: 600,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                    }}
                  >
                    <CheckCircle2 size={16} />
                    Kết nối thành công (HTTP 200 OK).
                  </span>
                )}
                {connectionStatus === "failed" && (
                  <span
                    style={{
                      fontSize: "13px",
                      color: "var(--color-danger)",
                      fontWeight: 600,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                    }}
                  >
                    <AlertCircle size={16} />
                    Kết nối thất bại.
                  </span>
                )}
                {saveError && (
                  <span
                    style={{
                      fontSize: "13px",
                      color: "var(--color-danger)",
                      fontWeight: 600,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                    }}
                  >
                    <AlertCircle size={16} />
                    {saveError}
                  </span>
                )}
              </div>

              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                {HEALTH_ENDPOINTS[activeTab] && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleTestConnection}
                    disabled={testing || saving}
                  >
                    Kiểm tra kết nối
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleSave}
                  disabled={saving}
                >
                  <Save size={15} />
                  {saving ? "Đang lưu..." : "Lưu cấu hình"}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default SettingsPage;
