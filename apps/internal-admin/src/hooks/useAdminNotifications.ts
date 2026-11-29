import { useCallback, useEffect, useState } from "react";
import { useWebSocket } from "./useWebSocket";
import { adminFetch } from "../utils/adminAuth";

export interface AdminNotification {
  id: string;
  type: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

interface NotificationList {
  unreadCount: number;
  items: AdminNotification[];
}

const API = "http://localhost:3000/api/super-admin/notifications";

/**
 * Thông báo của Super Admin: tải từ API, tự cập nhật khi có sự kiện WebSocket.
 */
export const useAdminNotifications = () => {
  const [data, setData] = useState<NotificationList>({
    unreadCount: 0,
    items: [],
  });

  const request = useCallback(async (url: string, method = "GET") => {
    try {
      const res = await adminFetch(url, { method });
      if (res.ok) setData(await res.json());
    } catch (err) {
      console.error("Failed to load notifications:", err);
    }
  }, []);

  const refresh = useCallback(() => request(API), [request]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useWebSocket((event) => {
    if (
      event === "admin-notifications.updated" ||
      event === "tenant.buy-plan" ||
      event === "tenant.created" ||
      event === "invoice.approved"
    ) {
      refresh();
    }
  });

  return {
    ...data,
    refresh,
    markRead: (id: string) => request(`${API}/${id}/read`, "PUT"),
    markAllRead: () => request(`${API}/read-all`, "PUT"),
  };
};
