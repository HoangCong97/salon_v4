import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { formatCurrencyVND } from "@salon/shared-utils";
import { useAuthStore } from "../../store/useAuthStore";
import { api } from "../../utils/apiClient";

interface ReportSummary {
  period: string;
  totalRevenue: number;
  paymentMethods: {
    method: string;
    amount: number;
    invoiceCount: number;
    percentage: number;
  }[];
  topServices: {
    serviceId: string;
    name: string;
    count: number;
    revenue: number;
  }[];
}

const METHOD_LABELS: Record<string, { label: string; color: string }> = {
  BANK_TRANSFER: { label: "Chuyển khoản (Ví điện tử/Ngân hàng)", color: "var(--color-primary)" },
  CARD: { label: "Quẹt thẻ POS (Credit/Debit)", color: "var(--color-info)" },
  CREDIT: { label: "Quẹt thẻ POS (Credit/Debit)", color: "var(--color-info)" },
  CASH: { label: "Tiền mặt (Két thu ngân)", color: "var(--color-success)" },
};

const currentMonth = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
};

export default function Reports() {
  const tenantId = useAuthStore((s) => s.currentTenantId);
  const branchId = useAuthStore((s) => s.currentBranchId);
  const [month, setMonth] = useState(currentMonth);

  const { data, isLoading, error } = useQuery({
    queryKey: ["reports", tenantId, branchId, month],
    queryFn: () =>
      api.get<ReportSummary>(
        `/tenants/${tenantId}/branches/${branchId}/reports/summary?month=${month}`,
      ),
    enabled: !!tenantId && !!branchId,
  });

  const emptyText = isLoading
    ? "Đang tải..."
    : error
      ? "Không tải được báo cáo."
      : "Chưa có dữ liệu trong tháng này.";

  return (
    <div
      className="animate-fade-in"
      style={{ display: "flex", flexDirection: "column", gap: "24px" }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
        <label className="form-label" style={{ margin: 0 }}>
          Tháng báo cáo
        </label>
        <input
          type="month"
          className="form-input"
          style={{ width: "180px" }}
          value={month}
          max={currentMonth()}
          onChange={(e) => e.target.value && setMonth(e.target.value)}
        />
        {data && (
          <span style={{ color: "var(--text-secondary)", fontSize: "13px" }}>
            Tổng doanh thu: <strong>{formatCurrencyVND(data.totalRevenue)}</strong>
          </span>
        )}
      </div>

      <div
        style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "24px" }}
      >
        <div className="card">
          <h3 className="card-title">Doanh số theo hình thức thanh toán</h3>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "16px",
              marginTop: "12px",
            }}
          >
            {!data?.paymentMethods.length && (
              <p style={{ color: "var(--text-secondary)", margin: 0 }}>{emptyText}</p>
            )}
            {data?.paymentMethods.map((pm) => {
              const meta = METHOD_LABELS[pm.method] ?? {
                label: pm.method,
                color: "var(--text-secondary)",
              };
              return (
                <div key={pm.method}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      marginBottom: "4px",
                    }}
                  >
                    <span>
                      {meta.label}{" "}
                      <span style={{ color: "var(--text-secondary)", fontSize: "12px" }}>
                        ({pm.invoiceCount} hóa đơn)
                      </span>
                    </span>
                    <strong>
                      {formatCurrencyVND(pm.amount)} ({pm.percentage}%)
                    </strong>
                  </div>
                  <div
                    style={{
                      height: "8px",
                      background: "hsl(210, 40%, 92%)",
                      borderRadius: "4px",
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        width: `${pm.percentage}%`,
                        height: "100%",
                        background: meta.color,
                      }}
                    ></div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="card">
          <h3 className="card-title">Xếp hạng dịch vụ bán chạy nhất</h3>
          <div className="data-table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Tên dịch vụ</th>
                  <th>Số lượt thực hiện</th>
                  <th>Tổng doanh thu</th>
                </tr>
              </thead>
              <tbody>
                {!data?.topServices.length && (
                  <tr>
                    <td colSpan={3} style={{ textAlign: "center", color: "var(--text-secondary)" }}>
                      {emptyText}
                    </td>
                  </tr>
                )}
                {data?.topServices.map((s) => (
                  <tr key={s.serviceId}>
                    <td>{s.name}</td>
                    <td>{s.count} lượt</td>
                    <td>{formatCurrencyVND(s.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
