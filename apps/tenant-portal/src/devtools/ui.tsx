import React from "react";

/* Tailwind preflight đang tắt nên phải reset style mặc định của button/input */

export function Button({
  variant = "default",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "primary" | "danger" | "ghost";
}) {
  const variants = {
    default: "border border-solid border-gray-300 bg-white text-gray-700 hover:bg-gray-50",
    primary: "border border-solid border-blue-600 bg-blue-600 text-white hover:bg-blue-700",
    danger: "border border-solid border-red-200 bg-white text-red-600 hover:bg-red-50",
    ghost: "border-0 bg-transparent text-gray-500 hover:bg-gray-100 hover:text-gray-800",
  };
  return (
    <button
      type="button"
      className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 font-[inherit] text-xs font-medium disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${className}`}
      {...props}
    />
  );
}

export const inputClass =
  "rounded-md border border-solid border-gray-300 bg-white px-2 py-1 font-[inherit] text-xs text-gray-800 outline-none focus:border-blue-500";

export function Badge({
  tone,
  children,
}: {
  tone: "gray" | "green" | "red" | "amber" | "blue" | "purple";
  children: React.ReactNode;
}) {
  const tones = {
    gray: "bg-gray-100 text-gray-600",
    green: "bg-green-100 text-green-700",
    red: "bg-red-100 text-red-700",
    amber: "bg-amber-100 text-amber-700",
    blue: "bg-blue-100 text-blue-700",
    purple: "bg-purple-100 text-purple-700",
  };
  return (
    <span
      className={`inline-block shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

export function Section({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="border-0 border-b border-solid border-gray-200 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="m-0 text-xs font-semibold uppercase tracking-wide text-gray-500">
          {title}
        </h3>
        <div className="flex flex-wrap gap-1">{actions}</div>
      </div>
      {children}
    </section>
  );
}

export function CodeBlock({ value }: { value: unknown }) {
  return (
    <pre className="m-0 max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-md bg-gray-900 p-2 font-mono text-[11px] leading-relaxed text-gray-100">
      {toPrettyText(value)}
    </pre>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="m-0 py-8 text-center text-xs text-gray-400">{children}</p>;
}

/** Định dạng JSON đẹp; chuỗi JSON cũng được parse lại để thụt lề. */
export function toPrettyText(value: unknown): string {
  if (value === undefined) return "(trống)";
  if (typeof value === "string") {
    try {
      return JSON.stringify(JSON.parse(value), null, 2);
    } catch {
      return value || "(trống)";
    }
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export const formatTime = (ms: number) =>
  new Date(ms).toLocaleTimeString("vi-VN", { hour12: false });
