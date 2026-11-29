import React, { useEffect, useState } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { Database, FlaskConical, KeyRound, Network, Radio, Wrench, X } from "lucide-react";
import { isSimulating, networkStore, settingsStore, useStore } from "./store";
import NetworkTab from "./tabs/NetworkTab";
import WebSocketTab from "./tabs/WebSocketTab";
import StateTab from "./tabs/StateTab";
import SimulateTab from "./tabs/SimulateTab";
import AccountsTab from "./tabs/AccountsTab";

type TabId = "accounts" | "network" | "ws" | "state" | "simulate";

const TABS: { id: TabId; label: string; icon: React.ElementType }[] = [
  { id: "accounts", label: "Tài khoản", icon: KeyRound },
  { id: "network", label: "API", icon: Network },
  { id: "ws", label: "WebSocket", icon: Radio },
  { id: "state", label: "State", icon: Database },
  { id: "simulate", label: "Giả lập", icon: FlaskConical },
];

const UI_KEY = "devtools:ui";

function loadUi(): { open: boolean; tab: TabId } {
  try {
    const raw = sessionStorage.getItem(UI_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // Bỏ qua lỗi storage
  }
  return { open: false, tab: "network" };
}

export default function DevToolsPanel({ queryClient }: { queryClient: QueryClient }) {
  const [ui, setUi] = useState(loadUi);
  const settings = useStore(settingsStore);
  const network = useStore(networkStore);
  const errorCount = network.filter((e) => e.error || (e.status ?? 0) >= 400).length;
  const simulating = isSimulating(settings);

  useEffect(() => {
    try {
      sessionStorage.setItem(UI_KEY, JSON.stringify(ui));
    } catch {
      // Bỏ qua lỗi storage
    }
  }, [ui]);

  // Ctrl+Shift+D để bật/tắt panel
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "d") {
        e.preventDefault();
        setUi((prev) => ({ ...prev, open: !prev.open }));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  if (!ui.open) {
    return (
      <button
        type="button"
        title="Dev Tools (Ctrl+Shift+D)"
        onClick={() => setUi((prev) => ({ ...prev, open: true }))}
        className={`fixed bottom-3 right-3 z-[2147483000] flex cursor-pointer items-center gap-1.5 rounded-full border-0 px-3 py-2 font-[inherit] text-xs font-semibold text-white shadow-lg transition-opacity ${
          simulating ? "bg-amber-500 opacity-100" : "bg-gray-900 opacity-60 hover:opacity-100"
        }`}
      >
        <Wrench size={14} />
        {simulating && <span>Đang giả lập</span>}
        {errorCount > 0 && (
          <span className="rounded-full bg-red-500 px-1.5 text-[10px] leading-4">
            {errorCount}
          </span>
        )}
      </button>
    );
  }

  return (
    <div className="fixed bottom-0 right-0 top-0 z-[2147483000] flex w-[520px] max-w-full flex-col border-0 border-l border-solid border-gray-200 bg-white text-gray-800 shadow-2xl">
      <header className="flex items-center gap-2 border-0 border-b border-solid border-gray-200 bg-gray-900 px-3 py-2 text-white">
        <Wrench size={16} />
        <span className="text-sm font-semibold">Dev Tools</span>
        <span className="text-[11px] text-gray-400">Ctrl+Shift+D</span>
        {simulating && (
          <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-semibold">
            Đang giả lập
          </span>
        )}
        <button
          type="button"
          title="Đóng"
          onClick={() => setUi((prev) => ({ ...prev, open: false }))}
          className="ml-auto flex cursor-pointer rounded border-0 bg-transparent p-1 text-gray-300 hover:bg-white/10 hover:text-white"
        >
          <X size={16} />
        </button>
      </header>

      <nav className="flex border-0 border-b border-solid border-gray-200 bg-gray-50">
        {TABS.map(({ id, label, icon: Icon }) => {
          const active = ui.tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setUi((prev) => ({ ...prev, tab: id }))}
              className={`flex flex-1 cursor-pointer items-center justify-center gap-1.5 border-0 border-b-2 border-solid bg-transparent px-2 py-2 font-[inherit] text-xs font-medium ${
                active
                  ? "border-blue-600 text-blue-600"
                  : "border-transparent text-gray-500 hover:text-gray-800"
              }`}
            >
              <Icon size={14} />
              {label}
              {id === "network" && errorCount > 0 && (
                <span className="rounded-full bg-red-500 px-1.5 text-[10px] leading-4 text-white">
                  {errorCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="min-h-0 flex-1 overflow-y-auto text-xs">
        {ui.tab === "accounts" && <AccountsTab />}
        {ui.tab === "network" && <NetworkTab />}
        {ui.tab === "ws" && <WebSocketTab />}
        {ui.tab === "state" && <StateTab queryClient={queryClient} />}
        {ui.tab === "simulate" && <SimulateTab />}
      </div>
    </div>
  );
}
