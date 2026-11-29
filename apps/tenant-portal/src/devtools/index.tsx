import { createRoot } from "react-dom/client";
import type { QueryClient } from "@tanstack/react-query";
import DevToolsPanel from "./DevToolsPanel";
import { patchFetch, patchWebSocket } from "./interceptors";
import { settingsStore } from "./store";

/**
 * Khung điện thoại khi ép giao diện mobile trên màn hình rộng.
 * `transform` khiến các phần tử position: fixed bên trong bám theo khung thay vì cả cửa sổ.
 */
function applyLayoutFrame() {
  const { layout, mobileWidth } = settingsStore.get();
  const root = document.getElementById("root");
  const framed = layout === "mobile" && window.innerWidth > mobileWidth;

  if (root) {
    Object.assign(root.style, {
      width: framed ? `${mobileWidth}px` : "",
      height: framed ? "100vh" : "",
      margin: framed ? "0 auto" : "",
      overflow: framed ? "auto" : "",
      transform: framed ? "translateZ(0)" : "",
      boxShadow: framed ? "0 0 0 1px #d1d5db, 0 10px 40px rgba(0,0,0,0.15)" : "",
      background: framed ? "#fff" : "",
    });
  }
  document.body.style.background = framed ? "#e5e7eb" : "";

  // AdaptiveRouter lắng nghe resize để đọc lại layout bị ép
  window.dispatchEvent(new Event("resize"));
}

/**
 * Cài DevTools cho đội phát triển SaaS. Chỉ được gọi ở chế độ dev (xem main.tsx).
 * Phải chạy trước khi render app để bắt được cả các request lúc khởi động.
 */
export function installDevTools(queryClient: QueryClient) {
  patchFetch();
  patchWebSocket();

  let prev = settingsStore.get();
  settingsStore.subscribe(() => {
    const next = settingsStore.get();
    if (next.layout !== prev.layout || next.mobileWidth !== prev.mobileWidth) {
      applyLayoutFrame();
    }
    prev = next;
  });
  applyLayoutFrame();

  const host = document.createElement("div");
  host.id = "devtools-root";
  document.body.appendChild(host);
  createRoot(host).render(<DevToolsPanel queryClient={queryClient} />);
}
