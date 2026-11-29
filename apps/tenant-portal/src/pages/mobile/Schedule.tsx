import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "../../store/useAuthStore";
import { api } from "../../utils/apiClient";
import { queryKeys } from "../../utils/queryKeys";

interface BookingItem {
  id: string;
  customerName: string;
  service: { id: string; name: string; duration: number; price: number };
  staffId: string;
  startTime: string; // HH:mm
  status: string;
  note?: string;
}

// Trạng thái chi tiết lịch hẹn (BOOKING_DETAIL_STATUSES) → nhãn + màu
const STATUS_STYLE: Record<string, { label: string; badge: string; border: string }> = {
  PENDING: { label: "Chờ thợ", badge: "badge-warning", border: "var(--color-warning)" },
  CONFIRMED: { label: "Đã xác nhận", badge: "badge-primary", border: "var(--color-primary)" },
  IN_PROGRESS: { label: "Đang làm", badge: "badge-info", border: "var(--color-info)" },
  DONE: { label: "Đã hoàn thành", badge: "badge-success", border: "var(--color-success)" },
  COMPLETED: { label: "Đã hoàn thành", badge: "badge-success", border: "var(--color-success)" },
  CANCELLED: { label: "Đã hủy", badge: "badge-danger", border: "var(--color-danger)" },
  NO_SHOW: { label: "Khách không đến", badge: "badge-danger", border: "var(--color-danger)" },
};

/** Ngày hôm nay theo giờ Việt Nam, dạng yyyy-MM-dd */
function todayVN() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
}

export default function Schedule() {
  const { user, currentTenantId, currentBranchId } = useAuthStore();
  const date = todayVN();
  // Thợ chỉ xem lịch của mình; chủ / quản lý / thu ngân xem cả chi nhánh
  const onlyMine = user?.role === "EMPLOYEE";

  const { data = [], isLoading, isError, refetch } = useQuery<BookingItem[]>({
    queryKey: [...queryKeys.appointments.list(currentTenantId!, currentBranchId!), date],
    queryFn: () =>
      api.get(`/tenants/${currentTenantId}/bookings?branchId=${currentBranchId}&date=${date}`),
    enabled: !!currentTenantId && !!currentBranchId,
  });

  const items = onlyMine ? data.filter((b) => b.staffId === user?.id) : data;

  return (
    <div className="animate-fade-in flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="m-0 text-xl font-bold">
          {onlyMine ? "Lịch hẹn của tôi" : "Lịch hẹn chi nhánh"}
        </h2>
        <span className="badge badge-primary">Hôm nay</span>
      </div>

      {isLoading ? (
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="card h-[104px] animate-pulse opacity-60" />
          ))}
        </div>
      ) : isError ? (
        <div className="card flex flex-col items-center gap-3 py-8 text-center">
          <p className="m-0 text-[15px] text-[var(--text-secondary)]">
            Không tải được lịch hẹn.
          </p>
          <button
            type="button"
            onClick={() => refetch()}
            className="btn btn-primary min-h-[44px] px-5 font-[inherit]"
          >
            Thử lại
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="card py-10 text-center text-[15px] text-[var(--text-secondary)]">
          Chưa có dữ liệu lịch hẹn hôm nay.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {items.map((b) => {
            const st = STATUS_STYLE[b.status] ?? {
              label: b.status,
              badge: "badge-primary",
              border: "var(--border-color)",
            };
            return (
              <div
                key={b.id}
                className="card flex flex-col gap-3"
                style={{ borderLeft: `4px solid ${st.border}` }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-base font-bold">{b.startTime}</span>
                  <span className={`badge ${st.badge}`}>{st.label}</span>
                </div>
                <div>
                  <h4 className="m-0 font-semibold">{b.service.name}</h4>
                  <p className="m-0 mt-1 text-[13px] text-[var(--text-secondary)]">
                    Khách hàng: <strong>{b.customerName}</strong>
                  </p>
                  {b.note && (
                    <p className="m-0 mt-1 text-xs text-[var(--text-muted)]">
                      Ghi chú: {b.note}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
