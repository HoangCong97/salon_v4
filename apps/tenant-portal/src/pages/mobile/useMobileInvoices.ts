import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "../../store/useAuthStore";
import { api } from "../../utils/apiClient";
import { queryKeys } from "../../utils/queryKeys";
import { Invoice } from "../desktop/Invoices/types";

interface InvoicePage {
  items: Invoice[];
  nextCursor: string | null;
}

/** Ngày (yyyy-MM-dd) theo giờ VN của một mốc thời gian ISO */
const vnDate = (iso: string) =>
  new Date(new Date(iso).getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);

/**
 * Hóa đơn của một ngày cho thẻ doanh thu theo thợ: hôm nay nếu có hóa đơn,
 * không thì ngày gần nhất có hóa đơn. Chỉ tải đúng ngày đó (không tải cả lịch sử).
 */
export function useTopDayInvoices(resolveInvoice: (inv: Invoice) => Invoice) {
  const currentTenantId = useAuthStore((s) => s.currentTenantId);
  const currentBranchId = useAuthStore((s) => s.currentBranchId);
  const ready = !!currentTenantId && !!currentBranchId;
  const base = `/tenants/${currentTenantId}/branches/${currentBranchId}/invoices`;

  // Hóa đơn mới nhất → ngày cần hiển thị
  const latestQuery = useQuery({
    queryKey: queryKeys.invoices.page(currentTenantId!, currentBranchId!, {
      latest: true,
    }),
    queryFn: () => api.get<InvoicePage>(`${base}?limit=1`),
    enabled: ready,
  });
  const latest = latestQuery.data?.items[0];
  const day = latest ? vnDate(latest.createdAt) : null;

  const dayQuery = useQuery({
    queryKey: queryKeys.invoices.page(currentTenantId!, currentBranchId!, {
      from: day,
      to: day,
      wholeDay: true,
    }),
    // Một ngày thường vài chục hóa đơn; vẫn đi hết các trang nếu nhiều hơn 200
    queryFn: async () => {
      const items: Invoice[] = [];
      let cursor: string | null = null;
      do {
        const page: InvoicePage = await api.get<InvoicePage>(
          `${base}?from=${day}&to=${day}&limit=200${
            cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""
          }`,
        );
        items.push(...page.items);
        cursor = page.nextCursor;
      } while (cursor);
      return items;
    },
    enabled: ready && !!day,
  });

  const invoices = useMemo(
    () => (dayQuery.data ?? []).map(resolveInvoice),
    [dayQuery.data, resolveInvoice],
  );

  return {
    invoices,
    isLoading: latestQuery.isLoading || (!!day && dayQuery.isLoading),
  };
}

/**
 * Số HĐ + doanh thu đủ của từng ngày trong khoảng đang hiển thị của danh sách cuộn,
 * để tiêu đề nhóm ngày không bị thiếu khi ngày đó mới tải một phần.
 */
export function useDailyTotals(invoices: Invoice[], filterParams: string) {
  const currentTenantId = useAuthStore((s) => s.currentTenantId);
  const currentBranchId = useAuthStore((s) => s.currentBranchId);

  const from = invoices.length
    ? vnDate(invoices[invoices.length - 1].createdAt)
    : null;
  const to = invoices.length ? vnDate(invoices[0].createdAt) : null;

  const { data } = useQuery<{ date: string; count: number; totalNet: number }[]>(
    {
      queryKey: queryKeys.invoices.summary(currentTenantId!, currentBranchId!, {
        daily: true,
        from,
        to,
        filterParams,
      }),
      queryFn: () =>
        api.get(
          `/tenants/${currentTenantId}/branches/${currentBranchId}/invoices/daily-summary?${filterParams}&from=${from}&to=${to}`,
        ),
      enabled: !!currentTenantId && !!currentBranchId && !!from && !!to,
      placeholderData: (prev) => prev,
    },
  );

  return useMemo(
    () => new Map((data ?? []).map((d) => [d.date, d])),
    [data],
  );
}
