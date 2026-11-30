import { useState, useMemo, useCallback, useEffect } from "react";
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useAuthStore } from "../../../store/useAuthStore";
import { api } from "../../../utils/apiClient";
import { queryKeys } from "../../../utils/queryKeys";
import {
  Staff,
  Customer,
  Invoice,
  SimpleItem,
  InvoiceItem,
  PaymentMethod,
  OrderSource,
} from "./types";

/** Số hóa đơn mỗi lần tải (docs/api-list-convention.md) */
const PAGE_SIZE = 50;

interface InvoicePage {
  items: Invoice[];
  nextCursor: string | null;
}

interface InvoiceSummaryStats {
  totalRevenue: number;
  cashRevenue: number;
  transferRevenue: number;
  invoiceCount: number;
}

interface UseInvoicesOptions {
  /**
   * true (mặc định): lọc theo khoảng ngày (desktop, mặc định "Hôm nay").
   * false: không giới hạn ngày, cuộn dần từ mới đến cũ (mobile).
   */
  dateFilter?: boolean;
}

// Đọc mảng đã lưu trong localStorage (chỉ cho danh mục nhỏ: nhân viên, dịch vụ, kho, gói)
const getCachedArray = <T>(key: string): T[] | null => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? (parsed as T[]) : null;
  } catch {
    return null;
  }
};

const toISODate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const getTodayISO = () => toISODate(new Date());

const getStartOfWeekISO = () => {
  const d = new Date();
  const day = d.getDay();
  d.setDate(d.getDate() - day + (day === 0 ? -6 : 1));
  return toISODate(d);
};

const getEndOfWeekISO = () => {
  const d = new Date();
  const day = d.getDay();
  d.setDate(d.getDate() - day + (day === 0 ? 0 : 7));
  return toISODate(d);
};

const getStartOfMonthISO = () => {
  const d = new Date();
  return toISODate(new Date(d.getFullYear(), d.getMonth(), 1));
};

const getEndOfMonthISO = () => {
  const d = new Date();
  return toISODate(new Date(d.getFullYear(), d.getMonth() + 1, 0));
};

/**
 * Danh sách hóa đơn lọc + phân trang ở server (docs/api-list-convention.md),
 * dùng chung cho trang Hóa đơn desktop và mobile.
 */
export function useInvoices({ dateFilter = true }: UseInvoicesOptions = {}) {
  const { currentTenantId, currentBranchId, branches } = useAuthStore();
  const queryClient = useQueryClient();
  const ready = !!currentTenantId && !!currentBranchId;

  // Filter state
  const [datePreset, setDatePreset] = useState<
    "today" | "week" | "month" | "custom"
  >("today");
  const [startDate, setStartDate] = useState(getTodayISO);
  const [endDate, setEndDate] = useState(getTodayISO);
  const [selectedStaffId, setSelectedStaffId] = useState<string>("ALL");
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>("ALL");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("ALL");
  const [orderSource, setOrderSource] = useState<OrderSource>("ALL");
  // Tìm kiếm: chờ người dùng ngừng gõ 300ms rồi mới gọi server
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  // Selected Detail Invoice Modal
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);

  const handlePresetChange = (
    preset: "today" | "week" | "month" | "custom",
  ) => {
    setDatePreset(preset);
    if (preset === "today") {
      const today = getTodayISO();
      setStartDate(today);
      setEndDate(today);
    } else if (preset === "week") {
      setStartDate(getStartOfWeekISO());
      setEndDate(getEndOfWeekISO());
    } else if (preset === "month") {
      setStartDate(getStartOfMonthISO());
      setEndDate(getEndOfMonthISO());
    }
  };

  // Queries: danh mục dùng để hiển thị tên
  const {
    data: staffData,
    isLoading: staffLoading,
    error: staffError,
  } = useQuery<Staff[]>({
    queryKey: queryKeys.shifts.staff(currentTenantId!, currentBranchId!),
    queryFn: () =>
      api.get(
        `/tenants/${currentTenantId}/branches/${currentBranchId}/shifts/staff`,
      ),
    enabled: ready,
  });

  const { data: dbCustomers, error: customersError } = useQuery<Customer[]>({
    queryKey: queryKeys.customers.list(currentTenantId!),
    queryFn: () => api.get(`/tenants/${currentTenantId}/customers`),
    enabled: !!currentTenantId,
  });

  const { data: servicesData, error: servicesError } = useQuery<SimpleItem[]>({
    queryKey: queryKeys.services.list(currentTenantId!, currentBranchId),
    queryFn: () =>
      api.get(
        `/tenants/${currentTenantId}/services?branchId=${currentBranchId}`,
      ),
    enabled: ready,
  });

  const { data: inventoriesData, error: inventoriesError } = useQuery<
    SimpleItem[]
  >({
    queryKey: queryKeys.inventories.list(currentTenantId!, currentBranchId),
    queryFn: () =>
      api.get(
        `/tenants/${currentTenantId}/inventories?branchId=${currentBranchId}`,
      ),
    enabled: ready,
  });

  const { data: packagesData, error: packagesError } = useQuery<SimpleItem[]>({
    queryKey: queryKeys.servicePackages.list(currentTenantId!, currentBranchId),
    queryFn: () =>
      api.get(
        `/tenants/${currentTenantId}/services/packages?branchId=${currentBranchId}`,
      ),
    enabled: ready,
  });

  // --- Lọc + phân trang ở server ---
  const filters = useMemo(
    () => ({
      from: dateFilter ? startDate : "",
      to: dateFilter ? endDate : "",
      q: debouncedSearch,
      staffId: selectedStaffId !== "ALL" ? selectedStaffId : "",
      customerId: selectedCustomerId !== "ALL" ? selectedCustomerId : "",
      paymentMethod: paymentMethod !== "ALL" ? paymentMethod : "",
      orderSource: orderSource !== "ALL" ? orderSource : "",
    }),
    [
      dateFilter,
      startDate,
      endDate,
      debouncedSearch,
      selectedStaffId,
      selectedCustomerId,
      paymentMethod,
      orderSource,
    ],
  );
  const filterParams = useMemo(() => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => v && params.set(k, v));
    return params.toString();
  }, [filters]);
  const invoicesBase = `/tenants/${currentTenantId}/branches/${currentBranchId}/invoices`;

  const pagedQuery = useInfiniteQuery({
    queryKey: queryKeys.invoices.page(currentTenantId!, currentBranchId!, filters),
    queryFn: ({ pageParam }) =>
      api.get<InvoicePage>(
        `${invoicesBase}?${filterParams}&limit=${PAGE_SIZE}${
          pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ""
        }`,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    enabled: ready,
    // Đổi bộ lọc: giữ bảng cũ đến khi có dữ liệu mới, tránh nhấp nháy cả trang
    placeholderData: keepPreviousData,
  });

  const summaryQuery = useQuery<InvoiceSummaryStats>({
    queryKey: queryKeys.invoices.summary(
      currentTenantId!,
      currentBranchId!,
      filters,
    ),
    queryFn: () => api.get(`${invoicesBase}/summary?${filterParams}`),
    enabled: ready,
    placeholderData: keepPreviousData,
  });

  // Persist small catalog lists to localStorage for instant recovery when app resumes.
  // Hóa đơn KHÔNG lưu: danh sách lớn, JSON.stringify chặn giao diện và có thể vượt hạn mức 5MB.
  useEffect(() => {
    if (!currentTenantId || !currentBranchId) return;
    const save = (key: string, data?: unknown[]) => {
      if (!data || data.length === 0) return;
      try {
        localStorage.setItem(
          `${key}_${currentTenantId}_${currentBranchId}`,
          JSON.stringify(data),
        );
      } catch {}
    };
    save("cached_staff", staffData);
    save("cached_services", servicesData);
    save("cached_inventories", inventoriesData);
    save("cached_packages", packagesData);
  }, [
    currentTenantId,
    currentBranchId,
    staffData,
    servicesData,
    inventoriesData,
    packagesData,
  ]);

  // Dọn bản lưu hóa đơn cũ (trước đây cả danh sách hóa đơn được ghi vào localStorage)
  useEffect(() => {
    if (!currentTenantId || !currentBranchId) return;
    try {
      localStorage.removeItem(
        `cached_invoices_${currentTenantId}_${currentBranchId}`,
      );
    } catch {}
  }, [currentTenantId, currentBranchId]);

  // Fallback lists with persistent local cache support
  const activeStaff = useMemo(() => {
    if (staffData && staffData.length > 0) return staffData;
    if (currentTenantId && currentBranchId) {
      const cached = getCachedArray<Staff>(
        `cached_staff_${currentTenantId}_${currentBranchId}`,
      );
      if (cached) return cached;
    }
    return staffData || [];
  }, [staffData, currentTenantId, currentBranchId]);

  const customers = useMemo(() => {
    if (dbCustomers && dbCustomers.length > 0) return dbCustomers;
    const cached = getCachedArray<Customer>("pos_customers");
    return cached || dbCustomers || [];
  }, [dbCustomers]);

  const services = useMemo(() => {
    if (servicesData && servicesData.length > 0) return servicesData;
    return (
      (currentTenantId &&
        currentBranchId &&
        getCachedArray<SimpleItem>(
          `cached_services_${currentTenantId}_${currentBranchId}`,
        )) ||
      servicesData ||
      []
    );
  }, [servicesData, currentTenantId, currentBranchId]);

  const products = useMemo(() => {
    if (inventoriesData && inventoriesData.length > 0) return inventoriesData;
    return (
      (currentTenantId &&
        currentBranchId &&
        getCachedArray<SimpleItem>(
          `cached_inventories_${currentTenantId}_${currentBranchId}`,
        )) ||
      inventoriesData ||
      []
    );
  }, [inventoriesData, currentTenantId, currentBranchId]);

  const packages = useMemo(() => {
    if (packagesData && packagesData.length > 0) return packagesData;
    return (
      (currentTenantId &&
        currentBranchId &&
        getCachedArray<SimpleItem>(
          `cached_packages_${currentTenantId}_${currentBranchId}`,
        )) ||
      packagesData ||
      []
    );
  }, [packagesData, currentTenantId, currentBranchId]);

  const invoices = useMemo(
    (): Invoice[] => pagedQuery.data?.pages.flatMap((p) => p.items) ?? [],
    [pagedQuery.data],
  );

  // Tra cứu theo id bằng Map (thay cho .find() lồng trong vòng lặp)
  const nameMaps = useMemo(
    () => ({
      service: new Map(services.map((x) => [x.id, x.name])),
      product: new Map(products.map((x) => [x.id, x.name])),
      pkg: new Map(packages.map((x) => [x.id, x.name])),
      staff: new Map(activeStaff.map((s) => [s.id, s])),
    }),
    [services, products, packages, activeStaff],
  );

  // Giữ nguyên object đã xử lý của hóa đơn cũ khi tải thêm trang → các dòng (React.memo) không vẽ lại
  const resolveCache = useMemo(() => new WeakMap<Invoice, Invoice>(), [nameMaps]);

  // Resolve item names & staff details from DB item ID & Type
  const resolveInvoice = useCallback(
    (inv: Invoice): Invoice => {
      const cached = resolveCache.get(inv);
      if (cached) return cached;
      const resolvedItems = inv.items?.map((item: InvoiceItem): InvoiceItem => {
        let name = item.name;
        if (!name) {
          if (item.itemType === "SERVICE") {
            name = nameMaps.service.get(item.itemId) ?? "Dịch vụ";
          } else if (item.itemType === "PRODUCT") {
            name = nameMaps.product.get(item.itemId) ?? "Sản phẩm";
          } else if (item.itemType === "PACKAGE") {
            name = nameMaps.pkg.get(item.itemId) ?? "Gói combo";
          } else {
            name = "Mặt hàng";
          }
        }

        let stylist = item.stylist;
        if (!stylist && item.staffId) {
          const st = nameMaps.staff.get(item.staffId);
          if (st) {
            stylist = { id: st.id, name: st.name, avatar: st.avatar };
          }
        }

        return { ...item, name, stylist };
      });
      const resolved = { ...inv, items: resolvedItems || [] };
      resolveCache.set(inv, resolved);
      return resolved;
    },
    [nameMaps, resolveCache],
  );

  const resolvedInvoices = useMemo(
    () => invoices.map(resolveInvoice),
    [invoices, resolveInvoice],
  );

  // Tổng hợp lấy từ server: đúng cho toàn bộ kết quả lọc, không chỉ các trang đã tải
  const summaryStats: InvoiceSummaryStats = summaryQuery.data ?? {
    totalRevenue: 0,
    cashRevenue: 0,
    transferRevenue: 0,
    invoiceCount: 0,
  };

  const invoicesLoading = pagedQuery.isLoading;
  const invoicesError = pagedQuery.error;

  // If data already exists, DO NOT show blocking loading UI when refetching in background
  const hasData = invoices.length > 0 || activeStaff.length > 0;
  const loading = !hasData && (invoicesLoading || staffLoading);

  // Composite error message - only show if there is truly no data to present
  const error =
    !hasData &&
    (staffError ||
      customersError ||
      invoicesError ||
      servicesError ||
      inventoriesError ||
      packagesError)
      ? "Lỗi tải dữ liệu hóa đơn hoặc thông tin liên quan từ hệ thống."
      : null;

  // Delete invoice handler
  const handleDeleteInvoice = useCallback(
    async (invoiceId: string) => {
      if (!currentTenantId || !currentBranchId) return;
      if (!window.confirm("Bạn có chắc chắn muốn xóa hóa đơn này?")) return;
      try {
        await api.delete(
          `/tenants/${currentTenantId}/branches/${currentBranchId}/invoices/${invoiceId}`,
        );
        await queryClient.invalidateQueries({
          queryKey: queryKeys.invoices.all(currentTenantId, currentBranchId),
        });
        await queryClient.invalidateQueries({
          queryKey: queryKeys.dashboard.all(currentTenantId),
        });
        setSelectedInvoice(null);
      } catch (err) {
        alert(`Lỗi xóa hóa đơn: ${(err as any).message}`);
      }
    },
    [currentTenantId, currentBranchId, queryClient],
  );

  return {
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
    datePreset,
    handlePresetChange,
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
    searchQuery,
    setSearchQuery,
    resolvedInvoices,
    // Server đã lọc sẵn — giữ tên cũ cho các màn hình đang dùng
    filteredInvoices: resolvedInvoices,
    resolveInvoice,
    filterParams,
    summaryStats,
    handleDeleteInvoice,
    // Phân trang
    hasNextPage: !!pagedQuery.hasNextPage,
    isFetchingNextPage: pagedQuery.isFetchingNextPage,
    fetchNextPage: pagedQuery.fetchNextPage,
    isRefetching: pagedQuery.isFetching && !pagedQuery.isFetchingNextPage,
  };
}
