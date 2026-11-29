import React from "react";
import { AlertTriangle, ShieldAlert } from "lucide-react";
import { Modal } from "./Modal";

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: React.ReactNode;
  variant?: "primary" | "warning" | "danger";
  confirmLabel?: string;
  cancelLabel?: string;
  loading?: boolean;
  promptLabel?: string;
  promptPlaceholder?: string;
  promptValue?: string;
  onPromptChange?: (value: string) => void;
}

/** Hộp thoại xác nhận thay thế window.confirm / window.prompt */
export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  onClose,
  onConfirm,
  title,
  description,
  variant = "primary",
  confirmLabel = "Xác nhận",
  cancelLabel = "Hủy bỏ",
  loading = false,
  promptLabel,
  promptPlaceholder,
  promptValue = "",
  onPromptChange,
}) => {
  const isDanger = variant === "danger";
  const isWarning = variant === "warning";

  const confirmStyle: React.CSSProperties | undefined = isWarning
    ? { backgroundColor: "var(--color-warning)", color: "white" }
    : undefined;

  return (
    <Modal
      open={open}
      onClose={() => !loading && onClose()}
      title={title}
      size="sm"
      danger={isDanger}
      zIndex={130}
      icon={isDanger ? <ShieldAlert size={18} /> : <AlertTriangle size={18} />}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn ${isDanger ? "btn-danger" : "btn-primary"}`}
            style={confirmStyle}
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? "Đang xử lý..." : confirmLabel}
          </button>
        </>
      }
    >
      <div style={{ fontSize: "13.5px", color: "var(--text-secondary)", lineHeight: 1.6 }}>
        {description}
      </div>

      {promptLabel && onPromptChange && (
        <div className="form-group" style={{ marginTop: "14px", marginBottom: 0 }}>
          <label className="form-label">{promptLabel}</label>
          <textarea
            className="form-input"
            rows={2}
            style={{ height: "auto", padding: "10px 12px", resize: "vertical" }}
            placeholder={promptPlaceholder}
            value={promptValue}
            onChange={(e) => onPromptChange(e.target.value)}
          />
        </div>
      )}
    </Modal>
  );
};
