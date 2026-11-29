import React, { useState } from "react";
import {
  Bell,
  Search,
  LogOut,
  User,
  Settings,
  Database,
} from "lucide-react";
import { formatTimeAgo } from "@salon/shared-utils";
import { useAdminNotifications } from "../hooks/useAdminNotifications";
import { useWebSocketStatus } from "../hooks/useWebSocket";
import { clearAdminSession, getAdminProfile } from "../utils/adminAuth";
import AdminProfileModal from "./AdminProfileModal";

interface TopbarProps {
  activePage: string;
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  /** Enter ở ô tìm nhanh: mở trang Tenant và lọc theo từ khóa */
  onSearchSubmit: (term: string) => void;
}

const Topbar: React.FC<TopbarProps> = ({
  activePage,
  searchTerm,
  setSearchTerm,
  onSearchSubmit,
}) => {
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const notifications = useAdminNotifications();
  const liveConnected = useWebSocketStatus();
  const [adminProfile, setAdminProfile] = useState(getAdminProfile);

  // Determine page title and breadcrumbs
  const getPageTitleInfo = () => {
    switch (activePage) {
      case "dashboard":
        return { title: "Tổng quan Hệ thống", path: ["Hệ thống", "Tổng quan"] };
      case "tenants":
        return {
          title: "Quản lý Tenant (Salon)",
          path: ["Hệ thống", "Tenants"],
        };
      case "subscriptions":
        return {
          title: "Quản lý Gói dịch vụ & Doanh thu",
          path: ["Cấu hình", "Gói Dịch Vụ"],
        };
      case "settings":
        return {
          title: "Cài đặt & Tích hợp API",
          path: ["Cài đặt", "Cổng API"],
        };
      case "logs":
        return {
          title: "Nhật ký Hoạt động & Bảo mật",
          path: ["Hệ thống", "Audit Logs"],
        };
      default:
        return { title: "Trang Quản trị", path: ["Hệ thống"] };
    }
  };

  const pageInfo = getPageTitleInfo();

  return (
    <header
      style={{
        height: "70px",
        backgroundColor: "var(--bg-topbar)",
        borderBottom: "1px solid var(--border-color)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 24px",
        flexShrink: 0,
        position: "relative",
        zIndex: 10,
      }}
    >
      {/* Title & Breadcrumbs */}
      <div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "6px",
            fontSize: "12px",
            color: "var(--text-secondary)",
            marginBottom: "4px",
          }}
        >
          {pageInfo.path.map((segment, idx) => (
            <React.Fragment key={idx}>
              {idx > 0 && <span>/</span>}
              <span>{segment}</span>
            </React.Fragment>
          ))}
        </div>
        <h1
          style={{
            fontSize: "18px",
            fontWeight: 600,
            color: "var(--text-primary)",
          }}
        >
          {pageInfo.title}
        </h1>
      </div>

      {/* Utilities Section */}
      <div style={{ display: "flex", alignItems: "center", gap: "20px" }}>
        {/* Global Search Input */}
        <div style={{ position: "relative", width: "240px" }}>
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
            placeholder="Tìm salon (tên, SĐT, chủ)… Enter"
            title="Nhập tên salon, số điện thoại hoặc tên chủ rồi nhấn Enter"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") onSearchSubmit(searchTerm.trim());
            }}
            style={{
              padding: "8px 12px 8px 32px",
              fontSize: "13px",
              border: "1px solid var(--border-color)",
              borderRadius: "var(--radius-sm)",
              width: "100%",
              backgroundColor: "hsl(210, 40%, 97%)",
              transition: "all 0.15s ease",
            }}
            onFocus={(e) => {
              e.currentTarget.style.backgroundColor = "white";
              e.currentTarget.style.borderColor = "var(--color-primary)";
              e.currentTarget.style.boxShadow = "0 0 0 3px var(--border-focus)";
            }}
            onBlur={(e) => {
              e.currentTarget.style.backgroundColor = "hsl(210, 40%, 97%)";
              e.currentTarget.style.borderColor = "var(--border-color)";
              e.currentTarget.style.boxShadow = "none";
            }}
          />
        </div>

        {/* Database Status Indicator */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "6px",
            fontSize: "12px",
            color: liveConnected ? "var(--color-success)" : "var(--text-muted)",
            fontWeight: 500,
          }}
          title={
            liveConnected
              ? "Đang nhận cập nhật realtime từ máy chủ"
              : "Mất kết nối realtime, đang thử kết nối lại"
          }
        >
          <Database size={16} />
          <span
            style={{
              width: "8px",
              height: "8px",
              borderRadius: "var(--radius-full)",
              backgroundColor: liveConnected ? "var(--color-success)" : "var(--color-danger)",
              display: "inline-block",
            }}
          />
          {liveConnected ? "Live" : "Mất kết nối"}
        </div>

        {/* Notification Bell Dropdown */}
        <div style={{ position: "relative" }}>
          <button
            onClick={() => {
              if (!showNotifications) notifications.refresh();
              setShowNotifications(!showNotifications);
              setShowProfileMenu(false);
            }}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              padding: "6px",
              borderRadius: "var(--radius-sm)",
              color: "var(--text-secondary)",
              position: "relative",
            }}
          >
            <Bell size={20} />
            {notifications.unreadCount > 0 && (
              <div
                style={{
                  position: "absolute",
                  top: "4px",
                  right: "4px",
                  width: "8px",
                  height: "8px",
                  borderRadius: "var(--radius-full)",
                  backgroundColor: "var(--color-danger)",
                }}
              />
            )}
          </button>

          {showNotifications && (
            <div
              className="animate-fade-in"
              style={{
                position: "absolute",
                right: 0,
                top: "45px",
                width: "320px",
                backgroundColor: "white",
                border: "1px solid var(--border-color)",
                borderRadius: "var(--radius-md)",
                boxShadow: "var(--shadow-lg)",
                padding: "8px 0",
                display: "flex",
                flexDirection: "column",
              }}
            >
              <div
                style={{
                  padding: "10px 16px",
                  borderBottom: "1px solid var(--border-color)",
                  fontWeight: 600,
                  color: "var(--text-primary)",
                  fontSize: "14px",
                }}
              >
                Thông Báo
                {notifications.unreadCount > 0 &&
                  ` (${notifications.unreadCount} chưa đọc)`}
              </div>
              <div style={{ maxHeight: "240px", overflowY: "auto" }}>
                {notifications.items.length === 0 && (
                  <p
                    style={{
                      padding: "24px 16px",
                      margin: 0,
                      textAlign: "center",
                      fontSize: "13px",
                      color: "var(--text-muted)",
                    }}
                  >
                    Chưa có thông báo nào.
                  </p>
                )}
                {notifications.items.map((notif) => (
                  <div
                    key={notif.id}
                    onClick={() => !notif.isRead && notifications.markRead(notif.id)}
                    style={{
                      padding: "12px 16px",
                      borderBottom: "1px solid var(--border-color)",
                      backgroundColor: !notif.isRead
                        ? "var(--color-primary-light)"
                        : "transparent",
                      cursor: "pointer",
                      transition: "background-color 0.15s ease",
                    }}
                  >
                    <p
                      style={{
                        fontSize: "13px",
                        color: "var(--text-primary)",
                        margin: "0 0 4px 0",
                        lineHeight: 1.4,
                      }}
                    >
                      {notif.message}
                    </p>
                    <span
                      style={{ fontSize: "11px", color: "var(--text-muted)" }}
                    >
                      {formatTimeAgo(notif.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
              <button
                onClick={() => notifications.markAllRead()}
                disabled={notifications.unreadCount === 0}
                style={{
                  padding: "10px",
                  textAlign: "center",
                  background: "none",
                  border: "none",
                  color: "var(--color-primary)",
                  fontSize: "12px",
                  fontWeight: 600,
                  cursor: "pointer",
                  width: "100%",
                }}
              >
                Đánh dấu tất cả đã đọc
              </button>
            </div>
          )}
        </div>

        {/* Vertical Divider */}
        <div
          style={{
            width: "1px",
            height: "24px",
            backgroundColor: "var(--border-color)",
          }}
        />

        {/* User Account Dropdown Menu */}
        <div style={{ position: "relative" }}>
          <button
            onClick={() => {
              setShowProfileMenu(!showProfileMenu);
              setShowNotifications(false);
            }}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "10px",
            }}
          >
            <div
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "var(--radius-full)",
                backgroundColor: "var(--color-primary-light)",
                color: "var(--color-primary)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 600,
                fontSize: "14px",
              }}
            >
              {(adminProfile?.name || "AD").slice(0, 2).toUpperCase()}
            </div>
            <div style={{ textAlign: "left", display: "block" }}>
              <div
                style={{
                  fontSize: "13px",
                  fontWeight: 600,
                  color: "var(--text-primary)",
                }}
              >
                {adminProfile?.name || "Super Admin"}
              </div>
              <div style={{ fontSize: "11px", color: "var(--text-secondary)" }}>
                Super Admin
              </div>
            </div>
          </button>

          {showProfileMenu && (
            <div
              className="animate-fade-in"
              style={{
                position: "absolute",
                right: 0,
                top: "45px",
                width: "200px",
                backgroundColor: "white",
                border: "1px solid var(--border-color)",
                borderRadius: "var(--radius-md)",
                boxShadow: "var(--shadow-lg)",
                padding: "6px 0",
              }}
            >
              <div
                style={{
                  padding: "10px 16px",
                  borderBottom: "1px solid var(--border-color)",
                }}
              >
                <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>
                  Đã đăng nhập với
                </span>
                <p
                  style={{
                    fontSize: "13px",
                    fontWeight: 600,
                    color: "var(--text-primary)",
                    margin: "2px 0 0 0",
                  }}
                >
                  {adminProfile?.username || "—"}
                </p>
              </div>
              <button
                onClick={() => {
                  setShowProfileMenu(false);
                  setShowProfileModal(true);
                }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  width: "100%",
                  padding: "10px 16px",
                  background: "none",
                  border: "none",
                  textAlign: "left",
                  cursor: "pointer",
                  fontSize: "13px",
                  color: "var(--text-primary)",
                }}
              >
                <User size={16} /> Hồ sơ & đổi mật khẩu
              </button>
              <div
                style={{
                  height: "1px",
                  backgroundColor: "var(--border-color)",
                  margin: "4px 0",
                }}
              />
              <button
                onClick={() => {
                  clearAdminSession();
                  window.location.reload();
                }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  width: "100%",
                  padding: "10px 16px",
                  background: "none",
                  border: "none",
                  textAlign: "left",
                  cursor: "pointer",
                  fontSize: "13px",
                  color: "var(--color-danger)",
                }}
              >
                <LogOut size={16} /> Đăng xuất
              </button>
            </div>
          )}
        </div>
      </div>
      {showProfileModal && (
        <AdminProfileModal
          onClose={() => setShowProfileModal(false)}
          onNameChanged={(name) =>
            setAdminProfile((prev) => (prev ? { ...prev, name } : prev))
          }
        />
      )}
    </header>
  );
};

export default Topbar;
