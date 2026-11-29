import { useAuthStore } from "../store/useAuthStore";

/** Băng cảnh báo khi salon bị Super Admin tạm ngưng: chủ và nhân viên chỉ được xem */
export default function SuspendedBanner() {
  const tenantStatus = useAuthStore((state) => state.subscription?.tenantStatus);
  if (tenantStatus !== "SUSPENDED") return null;

  return (
    <div
      role="alert"
      className="flex-shrink-0 bg-amber-50 border-0 border-b border-solid border-amber-300 px-4 py-2.5 text-[13px] leading-snug text-amber-800"
    >
      <b>Salon đang bị tạm ngưng.</b> Bạn chỉ có thể xem dữ liệu, mọi thao tác
      thêm / sửa / xóa đã bị khóa. Vui lòng liên hệ bộ phận hỗ trợ để kích hoạt
      lại.
    </div>
  );
}
