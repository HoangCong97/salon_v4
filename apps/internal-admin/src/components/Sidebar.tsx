import React, { useState, useRef, useEffect } from "react";
import {
  LayoutDashboard,
  Store,
  CreditCard,
  Settings,
  ShieldAlert,
  Scissors,
  Pin,
  PinOff,
  X,
} from "lucide-react";

interface SidebarProps {
  activePage: string;
  setActivePage: (page: string) => void;
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_GROUPS = [
  {
    label: "Điều hành",
    items: [
      { id: "dashboard", label: "Tổng quan", icon: LayoutDashboard },
      { id: "tenants", label: "Quản lý Salon", icon: Store },
      { id: "subscriptions", label: "Gói Dịch Vụ", icon: CreditCard },
    ],
  },
  {
    label: "Hệ thống",
    items: [
      { id: "settings", label: "Cấu Hình", icon: Settings },
      { id: "logs", label: "Nhật Ký Hệ Thống", icon: ShieldAlert },
    ],
  },
];

const Sidebar: React.FC<SidebarProps> = ({
  activePage,
  setActivePage,
  collapsed,
  setCollapsed,
  mobileOpen,
  onCloseMobile,
}) => {
  const [isHovered, setIsHovered] = useState(false);
  const hoverTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isExpanded = !collapsed || isHovered || mobileOpen;

  useEffect(() => {
    if (!collapsed) setIsHovered(false);
  }, [collapsed]);

  useEffect(() => {
    return () => {
      if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
    };
  }, []);

  const handleMouseEnter = () => {
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
      hoverTimeoutRef.current = null;
    }
    if (collapsed) setIsHovered(true);
  };

  const handleMouseLeave = () => {
    if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
    hoverTimeoutRef.current = setTimeout(() => {
      setIsHovered(false);
    }, 120);
  };

  return (
    <>
      {mobileOpen && (
        <div className="admin-mobile-backdrop" onClick={onCloseMobile} />
      )}

      <div
        className="admin-sidebar-slot"
        style={{ width: collapsed ? "68px" : "256px" }}
      >
        <aside
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
          className={`admin-sidebar ${collapsed && isHovered ? "hover-shadow" : ""} ${
            mobileOpen ? "mobile-open" : ""
          }`}
          style={{ width: isExpanded ? "256px" : "68px" }}
        >
          {/* Brand Logo Header */}
          <div className={`admin-sidebar-brand ${!isExpanded ? "compact" : ""}`}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
              <div className="admin-sidebar-logo-mark">
                <Scissors size={19} color="white" />
              </div>
              {isExpanded && (
                <div style={{ lineHeight: 1.15 }}>
                  <div style={{ fontWeight: 700, fontSize: "15.5px", letterSpacing: "0.4px" }}>
                    SALON<span style={{ color: "hsl(217, 91%, 68%)" }}>SaaS</span>
                  </div>
                  <div
                    style={{
                      fontSize: "10px",
                      fontWeight: 600,
                      letterSpacing: "0.08em",
                      color: "rgba(255, 255, 255, 0.5)",
                      marginTop: "2px",
                    }}
                  >
                    SUPER ADMIN
                  </div>
                </div>
              )}
            </div>

            {mobileOpen && (
              <button
                type="button"
                className="admin-sidebar-close-mobile"
                onClick={onCloseMobile}
                aria-label="Đóng menu"
              >
                <X size={18} />
              </button>
            )}
          </div>

          {/* Navigation Groups */}
          <nav className="admin-sidebar-nav" aria-label="Điều hướng quản trị">
            {NAV_GROUPS.map((group) => (
              <div key={group.label} className="admin-sidebar-group">
                {isExpanded && (
                  <div className="admin-sidebar-group-label">{group.label}</div>
                )}
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activePage === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActivePage(item.id)}
                      title={!isExpanded ? item.label : undefined}
                      className={`admin-sidebar-nav-item ${isActive ? "active" : ""} ${
                        !isExpanded ? "compact" : ""
                      }`}
                    >
                      <Icon size={19} style={{ flexShrink: 0 }} />
                      {isExpanded && <span>{item.label}</span>}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>

          {/* Collapse Toggle Footer */}
          <div className="admin-sidebar-footer">
            <button
              type="button"
              onClick={() => setCollapsed(!collapsed)}
              title={!isExpanded ? (collapsed ? "Cố định thanh điều hướng" : "Bỏ cố định") : undefined}
              className={`admin-sidebar-pin-btn ${!collapsed ? "pinned" : ""} ${
                !isExpanded ? "compact" : ""
              }`}
            >
              {collapsed ? (
                <>
                  <Pin size={15} style={{ flexShrink: 0, transform: "rotate(45deg)" }} />
                  {isExpanded && <span>Cố định thanh điều hướng</span>}
                </>
              ) : (
                <>
                  <PinOff size={15} style={{ flexShrink: 0 }} />
                  {isExpanded && <span>Thu gọn thanh điều hướng</span>}
                </>
              )}
            </button>
          </div>
        </aside>
      </div>
    </>
  );
};

export default Sidebar;
