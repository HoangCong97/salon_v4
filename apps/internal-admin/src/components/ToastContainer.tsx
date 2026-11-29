import React, { useState, useEffect } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, LucideIcon, X } from "lucide-react";

export interface Toast {
  id: string;
  message: string;
  type: "success" | "info" | "warning" | "error";
}

let toastListener: ((toast: Toast) => void) | null = null;

/** Hiển thị thông báo nổi theo thời gian thực */
export const showToast = (message: string, type: Toast["type"] = "info") => {
  if (toastListener) {
    toastListener({
      id: Math.random().toString(36).substring(2, 9),
      message,
      type,
    });
  }
};

const TOAST_STYLE: Record<
  Toast["type"],
  { bg: string; color: string; Icon: LucideIcon }
> = {
  success: {
    bg: "var(--color-success-light)",
    color: "var(--color-success)",
    Icon: CheckCircle2,
  },
  error: {
    bg: "var(--color-danger-light)",
    color: "var(--color-danger)",
    Icon: AlertCircle,
  },
  warning: {
    bg: "var(--color-warning-light)",
    color: "var(--color-warning)",
    Icon: AlertTriangle,
  },
  info: {
    bg: "var(--color-primary-light)",
    color: "var(--color-primary)",
    Icon: Info,
  },
};

const ToastContainer: React.FC = () => {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  useEffect(() => {
    toastListener = (newToast) => {
      setToasts((prev) => [...prev, newToast]);
      setTimeout(() => {
        removeToast(newToast.id);
      }, 5000);
    };

    return () => {
      toastListener = null;
    };
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div className="admin-toast-stack">
      {toasts.map((toast) => {
        const { bg, color, Icon } = TOAST_STYLE[toast.type];
        return (
          <div key={toast.id} className={`admin-toast-item toast-slide-in ${toast.type}`}>
            <div
              style={{
                width: "30px",
                height: "30px",
                borderRadius: "50%",
                backgroundColor: bg,
                color,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Icon size={17} />
            </div>
            <div style={{ flex: 1, fontWeight: 500, paddingTop: "2px" }}>
              {toast.message}
            </div>
            <button
              type="button"
              className="admin-icon-btn"
              style={{ width: "26px", height: "26px" }}
              onClick={() => removeToast(toast.id)}
              aria-label="Đóng thông báo"
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
};

export default ToastContainer;
