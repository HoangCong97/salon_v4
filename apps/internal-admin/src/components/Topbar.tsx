import React, { useEffect, useRef, useState } from "react";
import {
  Bell,
  Search,
  LogOut,
  User,
  Menu,
  ChevronDown,
  X,
  CheckCheck,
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
  onOpenMobileMenu: () => void;
}

const PAGE_TITLES: Record<string, { title: string; path: string[] }> = {
  dashboard: { title: "Tổng quan Hệ thống", path: ["Hệ thống", "Tổng quan"] },
  tenants: { title: "Quản lý Salon (Tenants)", path: ["Điều hành", "Quản lý Salon"] },
  subscriptions: { title: "Gói Dịch Vụ & Hóa Đơn", path: ["Điều hành", "Gói Dịch Vụ"] },
  settings: { title: "Cấu Hình & Cổng Thanh Toán", path: ["Hệ thống", "Cấu Hình"] },
  logs: { title: "Nhật Ký Hoạt Động & Bảo Mật", path: ["Hệ thống", "Audit Logs"] },
};

const Topbar: React.FC<TopbarProps> = ({
  activePage,
  searchTerm,
  setSearchTerm,
  onSearchSubmit,
  onOpenMobileMenu,
}) => {
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const notifications = useAdminNotifications();
  const liveConnected = useWebSocketStatus();
  const [adminProfile, setAdminProfile] = useState(getAdminProfile);

  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const pageInfo = PAGE_TITLES[activePage] ?? { title: "Trang Quản trị", path: ["Hệ thống"] };

  // Đóng dropdown khi click ra ngoài hoặc nhấn Escape; phím "/" để focus ô tìm nhanh
  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (notifRef.current && !notifRef.current.contains(target)) {
        setShowNotifications(false);
      }
      if (profileRef.current && !profileRef.current.contains(target)) {
        setShowProfileMenu(false);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowNotifications(false);
        setShowProfileMenu(false);
      } else if (
        e.key === "/" &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA" &&
        document.activeElement?.tagName !== "SELECT"
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return (
    <header className="admin-topbar">
      {/* Left: Hamburger (mobile) + Breadcrumb & Title */}
      <div className="admin-topbar-left">
        <button
          type="button"
          className="admin-hamburger-btn"
          onClick={onOpenMobileMenu}
          aria-label="Mở thanh điều hướng"
        >
          <Menu size={19} />
        </button>

        <div style={{ minWidth: 0 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "6px",
              fontSize: "11.5px",
              color: "var(--text-secondary)",
              marginBottom: "2px",
            }}
          >
            {pageInfo.path.map((segment, idx) => (
              <React.Fragment key={idx}>
                {idx > 0 && <span style={{ color: "var(--text-muted)" }}>/</span>}
                <span>{segment}</span>
              </React.Fragment>
            ))}
          </div>
          <h1
            style={{
              fontSize: "17px",
              fontWeight: 700,
              color: "var(--text-primary)",
              margin: 0,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {pageInfo.title}
          </h1>
        </div>
      </div>

      {/* Right: Search, Live status, Notifications, Profile */}
      <div className="admin-topbar-actions">
        <div className="admin-topbar-search">
          <Search
            size={15}
            style={{
              position: "absolute",
              left: "11px",
              top: "50%",
              transform: "translateY(-50%)",
              color: "var(--text-muted)",
              pointerEvents: "none",
            }}
          />
          <input
            ref={searchInputRef}
            type="text"
            className="admin-topbar-search-input"
            placeholder="Tìm salon (tên, SĐT, chủ)…"
            title="Nhập tên salon, SĐT hoặc tên chủ rồi nhấn Enter (phím tắt: /)"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") onSearchSubmit(searchTerm.trim());
            }}
          />
          {searchTerm ? (
            <button
              type="button"
              onClick={() => setSearchTerm("")}
              aria-label="Xóa từ khóa tìm kiếm"
              style={{
                position: "absolute",
                right: "8px",
                top: "50%",
                transform: "translateY(-50%)",
                background: "none",
                border: "none",
                padding: "2px",
                color: "var(--text-muted)",
                cursor: "pointer",
                display: "flex",
              }}
            >
              <X size={14} />
            </button>
          ) : (
            <span className="admin-topbar-search-kbd">/</span>
          )}
        </div>

        {/* Realtime WebSocket Status Pill */}
        <div
          className={`admin-live-pill ${liveConnected ? "online" : "offline"}`}
          title={
            liveConnected
              ? "Đang nhận cập nhật realtime từ máy chủ"
              : "Mất kết nối realtime, đang thử kết nối lại"
          }
        >
          <span className="admin-live-dot" />
          <span className="admin-live-label">{liveConnected ? "Live" : "Mất kết nối"}</span>
        </div>

        {/* Notification Bell Dropdown */}
        <div ref={notifRef} style={{ position: "relative" }}>
          <button
            type="button"
            className="admin-icon-btn"
            aria-label="Thông báo"
            onClick={() => {
              if (!showNotifications) notifications.refresh();
              setShowNotifications((prev) => !prev);
              setShowProfileMenu(false);
            }}
          >
            <Bell size={19} />
            {notifications.unreadCount > 0 && (
              <span className="admin-badge-count">
                {notifications.unreadCount > 9 ? "9+" : notifications.unreadCount}
              </span>
            )}
          </button>

          {showNotifications && (
            <div className="admin-dropdown" style={{ width: "336px", maxWidth: "calc(100vw - 24px)" }}>
              <div
                style={{
                  padding: "12px 16px",
                  borderBottom: "1px solid var(--border-color)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span style={{ fontWeight: 700, fontSize: "13.5px", color: "var(--text-primary)" }}>
                  Thông báo
                </span>
                {notifications.unreadCount > 0 && (
                  <span className="badge badge-primary" style={{ fontSize: "11px" }}>
                    {notifications.unreadCount} chưa đọc
                  </span>
                )}
              </div>

              <div style={{ maxHeight: "280px", overflowY: "auto" }}>
                {notifications.items.length === 0 ? (
                  <div
                    style={{
                      padding: "28px 16px",
                      textAlign: "center",
                      color: "var(--text-muted)",
                      fontSize: "13px",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: "8px",
                    }}
                  >
                    <Bell size={20} style={{ opacity: 0.45 }} />
                    <span>Chưa có thông báo nào.</span>
                  </div>
                ) : (
                  notifications.items.map((notif) => (
                    <div
                      key={notif.id}
                      onClick={() => !notif.isRead && notifications.markRead(notif.id)}
                      style={{
                        padding: "12px 16px",
                        borderBottom: "1px solid var(--admin-border-subtle)",
                        backgroundColor: !notif.isRead
                          ? "hsl(221, 83%, 97%)"
                          : "transparent",
                        cursor: notif.isRead ? "default" : "pointer",
                        display: "flex",
                        gap: "10px",
                        alignItems: "flex-start",
                        transition: "background-color 0.12s ease",
                      }}
                    >
                      <span
                        style={{
                          width: "7px",
                          height: "7px",
                          borderRadius: "50%",
                          marginTop: "6px",
                          flexShrink: 0,
                          backgroundColor: !notif.isRead
                            ? "var(--color-primary)"
                            : "transparent",
                        }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p
                          style={{
                            fontSize: "13px",
                            color: "var(--text-primary)",
                            margin: "0 0 4px 0",
                            lineHeight: 1.45,
                            fontWeight: !notif.isRead ? 500 : 400,
                          }}
                        >
                          {notif.message}
                        </p>
                        <span style={{ fontSize: "11px", color: "var(--text-muted)" }}>
                          {formatTimeAgo(notif.createdAt)}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <button
                type="button"
                onClick={() => notifications.markAllRead()}
                disabled={notifications.unreadCount === 0}
                style={{
                  padding: "10px 16px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "6px",
                  background: "hsl(210, 40%, 98.5%)",
                  border: "none",
                  borderTop: "1px solid var(--border-color)",
                  color:
                    notifications.unreadCount > 0
                      ? "var(--color-primary)"
                      : "var(--text-muted)",
                  fontSize: "12.5px",
                  fontWeight: 600,
                  cursor: notifications.unreadCount > 0 ? "pointer" : "default",
                  width: "100%",
                }}
              >
                <CheckCheck size={14} />
                Đánh dấu tất cả đã đọc
              </button>
            </div>
          )}
        </div>

        <div style={{ width: "1px", height: "22px", backgroundColor: "var(--border-color)" }} />

        {/* User Account Dropdown */}
        <div ref={profileRef} style={{ position: "relative" }}>
          <button
            type="button"
            className="admin-profile-btn"
            onClick={() => {
              setShowProfileMenu((prev) => !prev);
              setShowNotifications(false);
            }}
          >
            <div
              style={{
                width: "34px",
                height: "34px",
                borderRadius: "var(--radius-full)",
                background: "linear-gradient(135deg, var(--color-primary) 0%, hsl(221, 83%, 42%) 100%)",
                color: "white",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 700,
                fontSize: "13px",
                flexShrink: 0,
              }}
            >
              {(adminProfile?.name || "AD").slice(0, 2).toUpperCase()}
            </div>
            <div className="admin-profile-meta" style={{ textAlign: "left", lineHeight: 1.25 }}>
              <div style={{ fontSize: "13px", fontWeight: 600, color: "var(--text-primary)" }}>
                {adminProfile?.name || "Super Admin"}
              </div>
              <div style={{ fontSize: "11px", color: "var(--text-secondary)" }}>
                Super Admin
              </div>
            </div>
            <ChevronDown size={14} color="var(--text-muted)" />
          </button>

          {showProfileMenu && (
            <div className="admin-dropdown" style={{ width: "220px", padding: "6px 0" }}>
              <div
                style={{
                  padding: "10px 14px",
                  borderBottom: "1px solid var(--admin-border-subtle)",
                }}
              >
                <span style={{ fontSize: "11.5px", color: "var(--text-muted)" }}>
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
                type="button"
                className="admin-dropdown-item"
                onClick={() => {
                  setShowProfileMenu(false);
                  setShowProfileModal(true);
                }}
              >
                <User size={15} /> Hồ sơ & đổi mật khẩu
              </button>

              <div
                style={{
                  height: "1px",
                  backgroundColor: "var(--admin-border-subtle)",
                  margin: "4px 0",
                }}
              />

              <button
                type="button"
                className="admin-dropdown-item danger"
                onClick={() => {
                  clearAdminSession();
                  window.location.reload();
                }}
              >
                <LogOut size={15} /> Đăng xuất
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
