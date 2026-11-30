import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "../store/useAuthStore";
import { api } from "../utils/apiClient";
import { queryKeys } from "../utils/queryKeys";

// Giống default của cột branches.open_time / close_time trong schema
const DEFAULT_OPEN_TIME = "08:30";
const DEFAULT_CLOSE_TIME = "20:30";

/**
 * Giờ mở/đóng cửa của chi nhánh đang chọn — dùng làm ca trực mặc định
 * cho nhân viên chưa được xếp ca.
 */
export function useBranchHours() {
  const currentTenantId = useAuthStore((s) => s.currentTenantId);
  const currentBranchId = useAuthStore((s) => s.currentBranchId);
  const { data: branches = [] } = useQuery<
    { id: string; openTime?: string; closeTime?: string }[]
  >({
    queryKey: queryKeys.branches.list(currentTenantId!),
    queryFn: () => api.get(`/tenants/${currentTenantId}/branches`),
    enabled: !!currentTenantId,
  });
  const branch = branches.find((b) => b.id === currentBranchId);
  return {
    openTime: branch?.openTime || DEFAULT_OPEN_TIME,
    closeTime: branch?.closeTime || DEFAULT_CLOSE_TIME,
  };
}

/** "08:30" -> "08h30", "21:00" -> "21h" */
export function formatHourLabel(hhmm: string): string {
  const [h, m] = hhmm.split(":");
  return m && m !== "00" ? `${h}h${m}` : `${h}h`;
}

/** Mốc chia ca sáng/chiều: giữa giờ mở và đóng cửa, làm tròn 30 phút */
export function getMidShiftTime(openTime: string, closeTime: string): string {
  const toMin = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m;
  };
  const mid =
    Math.round((toMin(openTime) + toMin(closeTime)) / 2 / 30) * 30;
  return `${String(Math.floor(mid / 60)).padStart(2, "0")}:${String(mid % 60).padStart(2, "0")}`;
}
