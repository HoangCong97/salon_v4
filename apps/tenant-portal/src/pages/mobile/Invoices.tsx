import React, { useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { TriangleAlert } from "lucide-react";
import { useInvoices } from "../desktop/Invoices/useInvoices";
import { useAuthStore } from "../../store/useAuthStore";
import StaffDailyRevenueCard from "./components/StaffDailyRevenueCard";
import MobileInvoiceList from "./components/MobileInvoiceList";
import MobileInvoiceDetailModal from "./components/MobileInvoiceDetailModal";
import POSOverlayButton from "./components/POSOverlayButton";
import { useTopDayInvoices, useDailyTotals } from "./useMobileInvoices";

export default function MobileInvoicesPage() {
  const {
    loading,
    error,
    activeStaff,
    resolvedInvoices,
    resolveInvoice,
    filterParams,
    summaryStats,
    searchQuery,
    setSearchQuery,
    paymentMethod,
    setPaymentMethod,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    selectedInvoice,
    setSelectedInvoice,
    handleDeleteInvoice,
  } = useInvoices({ dateFilter: false });

  // Thẻ doanh thu theo thợ: chỉ tải hóa đơn của một ngày (hôm nay / ngày gần nhất có hóa đơn)
  const topDay = useTopDayInvoices(resolveInvoice);
  // Tiêu đề nhóm ngày trong danh sách: số liệu đủ của ngày, kể cả khi mới tải một phần
  const dayTotals = useDailyTotals(resolvedInvoices, filterParams);
  const handleLoadMore = useCallback(() => {
    fetchNextPage();
  }, [fetchNextPage]);

  const navigate = useNavigate();
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const canEdit = hasPermission("invoice.edit");
  const canDelete = hasPermission("invoice.delete");

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        width: "100%",
        gap: 0,
        position: "relative",
        background: "#ffffff",
        overflow: "hidden",
      }}
    >
      {error && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "6px",
            padding: "8px 12px",
            background: "var(--color-danger-light)",
            color: "var(--color-danger)",
            fontSize: "12px",
          }}
        >
          <TriangleAlert size={14} style={{ flexShrink: 0 }} />
          {error}
        </div>
      )}

      {/* TOP SECTION: 40% height ratio - Staff Revenue Table */}
      <div style={{ flex: 4, minHeight: 0 }}>
        <StaffDailyRevenueCard
          staffList={activeStaff}
          todayInvoices={topDay.invoices}
          isLoading={topDay.isLoading}
        />
      </div>

      {/* Visual Separator Bar */}
      <div
        style={{
          height: "8px",
          background: "#f1f5f9",
          borderTop: "1px solid #e2e8f0",
          borderBottom: "1px solid #e2e8f0",
          flexShrink: 0,
        }}
      />

      {/* BOTTOM SECTION: 60% height ratio - Invoice List */}
      <div style={{ flex: 6, minHeight: 0 }}>
        <MobileInvoiceList
          invoices={resolvedInvoices}
          isLoading={loading}
          onSelectInvoice={setSelectedInvoice}
          server={{
            searchQuery,
            setSearchQuery,
            paymentMethod,
            setPaymentMethod,
            totalCount: summaryStats.invoiceCount,
            dayTotals,
            hasNextPage,
            isFetchingNextPage,
            onLoadMore: handleLoadMore,
          }}
        />
      </div>

      {/* Floating Overlay Button to navigate to POS */}
      <POSOverlayButton />

      {/* Selected Invoice Detail Modal */}
      <MobileInvoiceDetailModal
        invoice={selectedInvoice}
        onClose={() => setSelectedInvoice(null)}
        onDelete={canDelete ? handleDeleteInvoice : undefined}
        onEdit={
          canEdit
            ? (inv) => {
                // Giống desktop: POS nhận hóa đơn qua state và mở ở chế độ sửa
                setSelectedInvoice(null);
                navigate("/pos", { state: { editInvoice: inv } });
              }
            : undefined
        }
      />
    </div>
  );
}
