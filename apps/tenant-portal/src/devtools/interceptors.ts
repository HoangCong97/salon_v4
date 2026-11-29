import {
  addNetworkEntry,
  addWsEntry,
  newId,
  settingsStore,
  updateNetworkEntry,
  wsStore,
} from "./store";

const MAX_BODY = 20_000;

const truncate = (text: string) =>
  text.length > MAX_BODY ? `${text.slice(0, MAX_BODY)}\n… (đã cắt bớt)` : text;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function describeBody(body: BodyInit | null | undefined): string | undefined {
  if (body == null) return undefined;
  if (typeof body === "string") return truncate(body);
  if (body instanceof FormData) return "[FormData]";
  if (body instanceof Blob) return `[Blob ${body.size} bytes]`;
  return `[${body.constructor?.name ?? "body"}]`;
}

/**
 * Bọc window.fetch: ghi log mọi request tới API và áp dụng giả lập mạng (trễ, lỗi, offline).
 */
export function patchFetch() {
  const originalFetch = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.includes("/api/")) return originalFetch(input, init);

    const method = (
      init?.method ?? (input instanceof Request ? input.method : "GET")
    ).toUpperCase();
    const path = url.replace(/^https?:\/\/[^/]+/, "");
    const id = newId();
    const startedAt = performance.now();
    addNetworkEntry({
      id,
      method,
      url,
      path,
      startedAt: Date.now(),
      requestBody: describeBody(init?.body),
    });

    const finish = (res: Response, simulated?: string) => {
      updateNetworkEntry(id, {
        status: res.status,
        duration: Math.round(performance.now() - startedAt),
        simulated,
      });
      res
        .clone()
        .text()
        .then((text) => updateNetworkEntry(id, { responseBody: truncate(text) }))
        .catch(() => {});
      return res;
    };

    const sim = settingsStore.get();
    const simApplies = !sim.pathFilter || path.includes(sim.pathFilter);

    try {
      if (simApplies && sim.delayMs > 0) await sleep(sim.delayMs);
      if (simApplies && sim.offline) {
        throw new TypeError("Failed to fetch (DevTools: giả lập offline)");
      }
      if (simApplies && sim.failRate > 0 && Math.random() * 100 < sim.failRate) {
        const fake = new Response(
          JSON.stringify({ message: "DevTools: lỗi server giả lập" }),
          {
            status: 500,
            statusText: "Simulated Error",
            headers: { "Content-Type": "application/json" },
          },
        );
        return finish(fake, "Lỗi 500 giả lập");
      }
      const res = await originalFetch(input, init);
      return finish(res, simApplies && sim.delayMs > 0 ? `Trễ +${sim.delayMs}ms` : undefined);
    } catch (err) {
      updateNetworkEntry(id, {
        duration: Math.round(performance.now() - startedAt),
        error: err instanceof Error ? err.message : String(err),
        simulated: simApplies && sim.offline ? "Offline giả lập" : undefined,
      });
      throw err;
    }
  };
}

/** Đang phát sự kiện giả — để log đánh dấu là "injected" thay vì "message". */
let injecting = false;

/**
 * Bọc window.WebSocket: ghi log kết nối và các sự kiện realtime của app.
 * Bỏ qua socket HMR của Vite.
 */
export function patchWebSocket() {
  const OriginalWebSocket = window.WebSocket;

  class TrackedWebSocket extends OriginalWebSocket {
    constructor(url: string | URL, protocols?: string | string[]) {
      super(url, protocols);
      const isViteHmr = [protocols].flat().some((p) => p?.startsWith("vite"));
      if (isViteHmr) return;

      wsStore.set((prev) => ({ ...prev, url: String(url), socket: this }));
      addWsEntry({ kind: "connect", detail: String(url) });

      this.addEventListener("open", () => addWsEntry({ kind: "open" }));
      this.addEventListener("close", (e) =>
        addWsEntry({ kind: "close", detail: `code ${e.code}${e.reason ? ` · ${e.reason}` : ""}` }),
      );
      this.addEventListener("error", () => addWsEntry({ kind: "error" }));
      this.addEventListener("message", (e) => {
        let event: string | undefined;
        let data: unknown = e.data;
        try {
          const payload = JSON.parse(e.data);
          event = payload?.event;
          data = payload?.data;
        } catch {
          // Tin nhắn không phải JSON — giữ nguyên dạng text
        }
        addWsEntry({ kind: injecting ? "injected" : "message", event, data });
      });
    }
  }

  window.WebSocket = TrackedWebSocket;
}

/** Phát một sự kiện giả như thể server gửi xuống, để test luồng đồng bộ realtime. */
export function injectWsEvent(event: string, data: unknown): boolean {
  const socket = wsStore.get().socket;
  if (!socket) return false;
  injecting = true;
  try {
    socket.dispatchEvent(
      new MessageEvent("message", { data: JSON.stringify({ event, data }) }),
    );
  } finally {
    injecting = false;
  }
  return true;
}
