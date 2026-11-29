/**
 * Cho phép DevTools ép giao diện mobile/desktop.
 * File này được import bởi AdaptiveRouter nên phải thật nhẹ; ở production luôn trả về null.
 */
export type ForcedLayout = "mobile" | "desktop";

export const LAYOUT_KEY = "devtools:layout";

export function getForcedLayout(): ForcedLayout | null {
  if (!import.meta.env.DEV) return null;
  try {
    const value = localStorage.getItem(LAYOUT_KEY);
    return value === "mobile" || value === "desktop" ? value : null;
  } catch {
    return null;
  }
}
