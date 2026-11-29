import { useAuthStore } from "../store/useAuthStore";

/**
 * Băng cảnh báo đầu trang:
 * - Super Admin đang đăng nhập thay chủ salon (có nút Thoát)
 * - Salon bị tạm ngưng, hoặc gói dịch vụ đã hết hạn → chỉ được xem
 * `onRenew`: mở bảng chọn gói (chỉ có trên desktop)
 */
export default function SuspendedBanner({ onRenew }: { onRenew?: () => void }) {
  const impersonatedBy = useAuthStore((state) => state.user?.impersonatedBy);
  const tenantStatus = useAuthStore((state) => state.subscription?.tenantStatus);
  const planStatus = useAuthStore((state) => state.subscription?.planStatus);
  const logout = useAuthStore((state) => state.logout);

  const suspended = tenantStatus === "SUSPENDED";
  const expired = !suspended && planStatus === "EXPIRED";

  return (
    <>
      {impersonatedBy && (
        <div
          role="status"
          className="flex flex-shrink-0 items-center justify-between gap-3 border-0 border-b border-solid border-violet-300 bg-violet-50 px-4 py-2 text-[13px] leading-snug text-violet-900"
        >
          <span>
            <b>Đang đăng nhập thay chủ salon</b> với quyền Super Admin ({impersonatedBy}). Phiên
            tự hết hạn sau 30 phút; mọi thao tác được ghi nhật ký.
          </span>
          <button
            type="button"
            onClick={logout}
            className="min-h-[36px] flex-shrink-0 cursor-pointer rounded-md border border-solid border-violet-400 bg-white px-3 font-[inherit] text-[13px] font-semibold text-violet-800"
          >
            Thoát
          </button>
        </div>
      )}
      {(suspended || expired) && (
        <div
          role="alert"
          className="flex flex-shrink-0 items-center justify-between gap-3 border-0 border-b border-solid border-amber-300 bg-amber-50 px-4 py-2.5 text-[13px] leading-snug text-amber-800"
        >
          <span>
            {suspended ? (
              <>
                <b>Salon đang bị tạm ngưng.</b> Bạn chỉ có thể xem dữ liệu, mọi thao tác thêm /
                sửa / xóa đã bị khóa. Vui lòng liên hệ bộ phận hỗ trợ để kích hoạt lại.
              </>
            ) : (
              <>
                <b>Gói dịch vụ đã hết hạn.</b> Bạn chỉ có thể xem dữ liệu, mọi thao tác thêm / sửa
                / xóa đã bị khóa. Vui lòng gia hạn gói để tiếp tục sử dụng.
              </>
            )}
          </span>
          {expired && onRenew && (
            <button
              type="button"
              onClick={onRenew}
              className="min-h-[36px] flex-shrink-0 cursor-pointer rounded-md border-0 bg-amber-600 px-3 font-[inherit] text-[13px] font-semibold text-white"
            >
              Gia hạn gói
            </button>
          )}
        </div>
      )}
    </>
  );
}
