import React, { useEffect, useState } from "react";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";
import ToastContainer, { showToast } from "./ToastContainer";
import { useWebSocket } from "../hooks/useWebSocket";

interface LayoutProps {
  children: React.ReactNode;
  activePage: string;
  setActivePage: (page: string) => void;
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  onSearchSubmit: (term: string) => void;
}

const Layout: React.FC<LayoutProps> = ({
  children,
  activePage,
  setActivePage,
  searchTerm,
  setSearchTerm,
  onSearchSubmit,
}) => {
  const [collapsed, setCollapsed] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  // Lắng nghe các sự kiện WebSocket để hiển thị thông báo Toast toàn màn hình
  useWebSocket((event, data) => {
    switch (event) {
      case "tenant.buy-plan":
        showToast(
          `Salon "${data.tenantName}" đăng ký mua gói dịch vụ ${data.planName}. Vui lòng kiểm duyệt thanh toán.`,
          "info",
        );
        break;
      case "invoice.approved":
        showToast(
          `Đã duyệt thanh toán hóa đơn ${data.id} cho Salon "${data.salonName}".`,
          "success",
        );
        break;
      case "invoice.cancelled":
        showToast(
          `Đã từ chối hóa đơn ${data.id} của Salon "${data.salonName}".`,
          "warning",
        );
        break;
      case "tenant.created":
        showToast(
          `Đã khởi tạo mới Salon "${data.name}" (Gói ${data.planCode}).`,
          "success",
        );
        break;
      case "tenant.status-updated":
        showToast(
          `Salon "${data.name}" chuyển sang trạng thái: ${data.status === "ACTIVE" ? "Hoạt động" : "Tạm ngưng"}.`,
          data.status === "ACTIVE" ? "success" : "warning",
        );
        break;
      case "tenant.plan-changed":
        showToast(
          `Đã chuyển Salon "${data.name}" sang gói ${data.planCode}.`,
          "success",
        );
        break;
      case "tenant.deleted":
        showToast(`Đã xóa Salon "${data.name}".`, "warning");
        break;
      default:
        break;
    }
  });

  return (
    <div className="admin-shell">
      <ToastContainer />

      <Sidebar
        activePage={activePage}
        setActivePage={(page) => {
          setActivePage(page);
          setMobileMenuOpen(false);
        }}
        collapsed={collapsed}
        setCollapsed={setCollapsed}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="admin-main-col">
        <Topbar
          activePage={activePage}
          searchTerm={searchTerm}
          setSearchTerm={setSearchTerm}
          onSearchSubmit={onSearchSubmit}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="admin-content">
          <div className="admin-content-inner">{children}</div>
        </main>
      </div>
    </div>
  );
};

export default Layout;
