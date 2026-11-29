import React, { useState } from "react";
import { AlertCircle, Check, Copy, Inbox, RefreshCw } from "lucide-react";

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ icon, title, description, action }) => (
  <div className="admin-empty-state">
    <div
      style={{
        width: "46px",
        height: "46px",
        borderRadius: "50%",
        backgroundColor: "hsl(210, 36%, 94%)",
        color: "var(--text-muted)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {icon ?? <Inbox size={22} />}
    </div>
    <div style={{ fontSize: "14px", fontWeight: 600, color: "var(--text-primary)" }}>{title}</div>
    {description && (
      <div style={{ fontSize: "12.5px", color: "var(--text-secondary)", maxWidth: "360px" }}>
        {description}
      </div>
    )}
    {action && <div style={{ marginTop: "6px" }}>{action}</div>}
  </div>
);

interface ErrorBannerProps {
  message: string;
  onRetry?: () => void;
}

export const ErrorBanner: React.FC<ErrorBannerProps> = ({ message, onRetry }) => (
  <div className="admin-error-banner" role="alert">
    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
      <AlertCircle size={17} style={{ flexShrink: 0 }} />
      <span>{message}</span>
    </div>
    {onRetry && (
      <button
        type="button"
        className="btn btn-secondary"
        style={{ height: "30px", padding: "0 12px", fontSize: "12.5px" }}
        onClick={onRetry}
      >
        <RefreshCw size={13} />
        Thử lại
      </button>
    )}
  </div>
);

interface SkeletonBoxProps {
  width?: string | number;
  height?: string | number;
  borderRadius?: string | number;
  style?: React.CSSProperties;
}

export const SkeletonBox: React.FC<SkeletonBoxProps> = ({
  width = "100%",
  height = 16,
  borderRadius = 6,
  style,
}) => <div className="admin-skeleton" style={{ width, height, borderRadius, ...style }} />;

export const SkeletonTableRows: React.FC<{ rows?: number; cols?: number }> = ({
  rows = 5,
  cols = 6,
}) => (
  <>
    {Array.from({ length: rows }).map((_, rIdx) => (
      <tr key={rIdx}>
        {Array.from({ length: cols }).map((__, cIdx) => (
          <td key={cIdx}>
            <SkeletonBox height={14} width={cIdx === 0 ? "70%" : cIdx === cols - 1 ? "60%" : "85%"} />
          </td>
        ))}
      </tr>
    ))}
  </>
);

interface CopyButtonProps {
  value: string;
  label?: string;
  variant?: "default" | "ghost";
}

export const CopyButton: React.FC<CopyButtonProps> = ({ value, label, variant = "default" }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Bỏ qua nếu trình duyệt chặn clipboard
    }
  };

  const isGhost = variant === "ghost";

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={copied ? "Đã sao chép" : "Sao chép"}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "4px",
        padding: label ? "4px 8px" : isGhost ? "4px" : "4px",
        borderRadius: "6px",
        border: isGhost ? "1px solid transparent" : "1px solid var(--border-color)",
        backgroundColor: copied
          ? "var(--color-success-light)"
          : isGhost
            ? "transparent"
            : "white",
        color: copied
          ? "var(--color-success)"
          : isGhost
            ? "var(--text-muted)"
            : "var(--text-secondary)",
        fontSize: "11.5px",
        fontWeight: 600,
        cursor: "pointer",
        transition: "all 0.15s ease",
        flexShrink: 0,
      }}
    >
      {copied ? <Check size={isGhost ? 13 : 12} /> : <Copy size={isGhost ? 13 : 12} />}
      {label && <span>{copied ? "Đã sao chép" : label}</span>}
    </button>
  );
};
