import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { formatTimeAgo } from "@salon/shared-utils";
import { api } from "../../utils/apiClient";
import { queryKeys } from "../../utils/queryKeys";
import { useAuthStore } from "../../store/useAuthStore";

interface NotificationList {
  unreadCount: number;
  items: {
    id: string;
    type: string;
    message: string;
    isRead: boolean;
    createdAt: string;
  }[];
}

/**
 * Chuông thông báo của salon. Dữ liệu từ bảng sys_notifications,
 * tự làm mới khi nhận sự kiện WebSocket "notifications.updated" (xem useWebSocketSync).
 */
export default function NotificationBell() {
  const tenantId = useAuthStore((s) => s.currentTenantId);
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const queryKey = queryKeys.notifications.all(tenantId ?? "");
  const { data } = useQuery({
    queryKey,
    queryFn: () => api.get<NotificationList>(`/tenants/${tenantId}/notifications`),
    enabled: !!tenantId,
  });

  const markRead = useMutation({
    mutationFn: (id?: string) =>
      api.put<NotificationList>(
        `/tenants/${tenantId}/notifications/${id ? `${id}/read` : "read-all"}`,
      ),
    onSuccess: (list) => queryClient.setQueryData(queryKey, list),
  });

  // Đóng dropdown khi bấm ra ngoài
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  const unreadCount = data?.unreadCount ?? 0;
  const items = data?.items ?? [];

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        title="Thông báo"
        onClick={() => setOpen((v) => !v)}
        className="relative flex cursor-pointer items-center border-0 bg-transparent p-0 text-inherit"
      >
        <Bell size={20} />
        {unreadCount > 0 && (
          <span className="absolute -right-1.5 -top-1.5 min-w-[16px] rounded-full bg-red-500 px-1 text-center text-[10px] font-semibold leading-4 text-white">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-9 z-50 w-80 overflow-hidden rounded-xl border border-solid border-gray-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-0 border-b border-solid border-gray-200 px-4 py-2.5">
            <span className="text-sm font-semibold text-gray-800">Thông báo</span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => markRead.mutate(undefined)}
                className="cursor-pointer border-0 bg-transparent p-0 font-[inherit] text-xs font-semibold text-blue-600 hover:underline"
              >
                Đánh dấu tất cả đã đọc
              </button>
            )}
          </div>
          <div className="max-h-80 overflow-y-auto">
            {items.length === 0 ? (
              <p className="m-0 px-4 py-8 text-center text-sm text-gray-400">
                Chưa có thông báo nào.
              </p>
            ) : (
              items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => !n.isRead && markRead.mutate(n.id)}
                  className={`block w-full cursor-pointer border-0 border-b border-solid border-gray-100 px-4 py-3 text-left font-[inherit] hover:bg-gray-50 ${
                    n.isRead ? "bg-white" : "bg-blue-50"
                  }`}
                >
                  <p className="m-0 mb-1 text-[13px] leading-snug text-gray-800">{n.message}</p>
                  <span className="text-[11px] text-gray-400">{formatTimeAgo(n.createdAt)}</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
