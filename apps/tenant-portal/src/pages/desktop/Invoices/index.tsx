import React, { useCallback } from "react";
import { useNavigate } from "react-router-dom";

import { InvoiceSummary } from "./InvoiceSummary";
import { InvoiceFilter } from "./InvoiceFilter";
import { InvoiceTable } from "./InvoiceTable";
import { InvoiceDetailModal } from "./InvoiceDetailModal";
import { LoadingState } from "../../../components/desktop/ui/LoadingState";
import { ErrorState } from "../../../components/desktop/ui/ErrorState";

import { useInvoices } from "./useInvoices";
import { useAuthStore } from "../../../store/useAuthStore";

import styles from "./Invoices.module.css";

export default function Invoices() {
  const {
    currentBranchId,
    branches,
    loading,
    error,
    activeStaff,
    customers,
    startDate,
    setStartDate,
    endDate,
    setEndDate,
    selectedStaffId,
    setSelectedStaffId,
    selectedCustomerId,
    setSelectedCustomerId,
    paymentMethod,
    setPaymentMethod,
    orderSource,
    setOrderSource,
    selectedInvoice,
    setSelectedInvoice,
    filteredInvoices,
    summaryStats,
    datePreset,
    handlePresetChange,
    handleDeleteInvoice,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    isRefetching,
  } = useInvoices();

  const navigate = useNavigate();
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const canEdit = hasPermission("invoice.edit");
  const canDelete = hasPermission("invoice.delete");

  // Giữ hàm ổn định giữa các lần render để các dòng bảng (React.memo) không vẽ lại
  const handleCloseModal = useCallback(() => {
    setSelectedInvoice(null);
  }, [setSelectedInvoice]);

  const handleEditInvoiceClick = useCallback(
    (invoice: any) => {
      navigate("/pos", { state: { editInvoice: invoice } });
      setSelectedInvoice(null);
    },
    [navigate, setSelectedInvoice],
  );

  const handleLoadMore = useCallback(() => {
    fetchNextPage();
  }, [fetchNextPage]);

  if (loading) {
    return <LoadingState text="Đang tải lịch sử hóa đơn..." />;
  }

  if (error) {
    return <ErrorState message={error} />;
  }

  return (
    <div className={`animate-fade-in ${styles.container}`}>
      {/* Dynamic Summary Cards */}
      <div className={styles.flexShrink0}>
        <InvoiceSummary
          totalRevenue={summaryStats.totalRevenue}
          cashRevenue={summaryStats.cashRevenue}
          transferRevenue={summaryStats.transferRevenue}
          invoiceCount={summaryStats.invoiceCount}
        />
      </div>

      {/* Merged Filters & Listing Table Panel */}
      <div className={`table-panel ${styles.tableWrapper}`}>
        <InvoiceFilter
          startDate={startDate}
          setStartDate={setStartDate}
          endDate={endDate}
          setEndDate={setEndDate}
          datePreset={datePreset}
          setDatePreset={handlePresetChange}
          selectedStaffId={selectedStaffId}
          setSelectedStaffId={setSelectedStaffId}
          selectedCustomerId={selectedCustomerId}
          setSelectedCustomerId={setSelectedCustomerId}
          paymentMethod={paymentMethod}
          setPaymentMethod={setPaymentMethod}
          orderSource={orderSource}
          setOrderSource={setOrderSource}
          activeStaff={activeStaff}
          customers={customers}
        />
        <InvoiceTable
          invoices={filteredInvoices}
          activeStaff={activeStaff}
          customers={customers}
          onViewDetail={setSelectedInvoice}
          onEditInvoice={handleEditInvoiceClick}
          onDeleteInvoice={handleDeleteInvoice}
          canEdit={canEdit}
          canDelete={canDelete}
          hasNextPage={hasNextPage}
          isFetchingNextPage={isFetchingNextPage}
          onLoadMore={handleLoadMore}
        />

        {/* Footer */}
        <div className="table-panel-footer">
          Đã tải {filteredInvoices.length}/{summaryStats.invoiceCount} hóa đơn
          {isRefetching && " · Đang cập nhật..."}
        </div>
      </div>

      {/* Detailed View Modal */}
      {selectedInvoice && (
        <InvoiceDetailModal
          invoice={selectedInvoice}
          onClose={handleCloseModal}
          activeStaff={activeStaff}
          customers={customers}
          branches={branches}
          currentBranchId={currentBranchId}
          canEdit={canEdit}
          onEditInvoice={handleEditInvoiceClick}
        />
      )}
    </div>
  );
}
