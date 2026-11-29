import { useSyncExternalStore } from "react";
import { LAYOUT_KEY, type ForcedLayout } from "./layoutOverride";

/**
 * Store nhỏ gọn cho DevTools (không dùng zustand để tách biệt hoàn toàn khỏi state của app).
 */
function createStore<T>(initial: T) {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set: (next: T | ((prev: T) => T)) => {
      state = typeof next === "function" ? (next as (prev: T) => T)(state) : next;
      listeners.forEach((l) => l());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

type Store<T> = ReturnType<typeof createStore<T>>;

export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get);
}

const MAX_ENTRIES = 200;
let nextId = 1;
export const newId = () => nextId++;

/* ----------------------------- Network log ----------------------------- */

export interface NetworkEntry {
  id: number;
  method: string;
  url: string;
  path: string;
  startedAt: number;
  duration?: number;
  status?: number;
  error?: string;
  simulated?: string;
  requestBody?: string;
  responseBody?: string;
}

export const networkStore = createStore<NetworkEntry[]>([]);

export function addNetworkEntry(entry: NetworkEntry) {
  networkStore.set((prev) => [entry, ...prev].slice(0, MAX_ENTRIES));
}

export function updateNetworkEntry(id: number, patch: Partial<NetworkEntry>) {
  networkStore.set((prev) =>
    prev.map((e) => (e.id === id ? { ...e, ...patch } : e)),
  );
}

/* ---------------------------- WebSocket log ---------------------------- */

export type WsKind = "connect" | "open" | "close" | "error" | "message" | "injected";

export interface WsEntry {
  id: number;
  time: number;
  kind: WsKind;
  detail?: string;
  event?: string;
  data?: unknown;
}

export interface WsState {
  url: string | null;
  readyState: number | null;
  socket: WebSocket | null;
  entries: WsEntry[];
}

export const wsStore = createStore<WsState>({
  url: null,
  readyState: null,
  socket: null,
  entries: [],
});

export function addWsEntry(entry: Omit<WsEntry, "id" | "time">) {
  wsStore.set((prev) => ({
    ...prev,
    readyState: prev.socket?.readyState ?? null,
    entries: [{ ...entry, id: newId(), time: Date.now() }, ...prev.entries].slice(
      0,
      MAX_ENTRIES,
    ),
  }));
}

/* ------------------------------ Settings ------------------------------- */

export interface DevSettings {
  delayMs: number;
  failRate: number;
  offline: boolean;
  pathFilter: string;
  layout: ForcedLayout | "auto";
  mobileWidth: number;
}

const SETTINGS_KEY = "devtools:settings";

const DEFAULT_SETTINGS: DevSettings = {
  delayMs: 0,
  failRate: 0,
  offline: false,
  pathFilter: "",
  layout: "auto",
  mobileWidth: 390,
};

function loadSettings(): DevSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export const settingsStore = createStore<DevSettings>(loadSettings());

settingsStore.subscribe(() => {
  const s = settingsStore.get();
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
    if (s.layout === "auto") localStorage.removeItem(LAYOUT_KEY);
    else localStorage.setItem(LAYOUT_KEY, s.layout);
  } catch {
    // Bỏ qua lỗi storage
  }
});

export function resetSettings() {
  settingsStore.set(DEFAULT_SETTINGS);
}

/** Có giả lập nào đang bật không — dùng để cảnh báo trên nút nổi. */
export function isSimulating(s: DevSettings) {
  return s.delayMs > 0 || s.failRate > 0 || s.offline || s.layout !== "auto";
}
