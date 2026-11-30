import { useState } from "react";
import { Send, Trash2, Unplug } from "lucide-react";
import { injectWsEvent } from "../interceptors";
import { useStore, wsStore, type WsKind } from "../store";
import { Badge, Button, CodeBlock, Empty, Section, formatTime, inputClass } from "../ui";

/** Các sự kiện mà useWebSocketSync đang xử lý */
const KNOWN_EVENTS = [
  "appointments.updated",
  "customers.updated",
  "dailyTurns.updated",
  "inventories.updated",
  "invoices.updated",
  "roles.updated",
  "services.updated",
  "shifts.updated",
  "attendance.updated",
  "staff.updated",
];

const READY_STATES: Record<number, { label: string; tone: "amber" | "green" | "red" | "gray" }> = {
  0: { label: "Đang kết nối", tone: "amber" },
  1: { label: "Đã kết nối", tone: "green" },
  2: { label: "Đang đóng", tone: "amber" },
  3: { label: "Đã ngắt", tone: "red" },
};

const KIND_TONES: Record<WsKind, "gray" | "green" | "red" | "blue" | "amber"> = {
  connect: "gray",
  open: "green",
  close: "red",
  error: "red",
  message: "blue",
  injected: "amber",
};

export default function WebSocketTab() {
  const ws = useStore(wsStore);
  const [eventName, setEventName] = useState(KNOWN_EVENTS[0]);
  const [payload, setPayload] = useState('{\n  "senderId": "devtools"\n}');
  const [payloadError, setPayloadError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const readyState = ws.socket?.readyState ?? ws.readyState;
  const status = readyState !== null ? READY_STATES[readyState] : null;

  const handleInject = () => {
    let data: unknown;
    try {
      data = payload.trim() ? JSON.parse(payload) : undefined;
    } catch {
      setPayloadError("Data không phải JSON hợp lệ");
      return;
    }
    setPayloadError(null);
    if (!injectWsEvent(eventName, data)) setPayloadError("Chưa có kết nối WebSocket nào");
  };

  return (
    <div>
      <Section
        title="Kết nối"
        actions={
          <Button
            variant="danger"
            disabled={readyState !== 1}
            title="Đóng kết nối để kiểm tra cơ chế tự kết nối lại (sau 5 giây)"
            onClick={() => ws.socket?.close(4000, "DevTools ngắt thử")}
          >
            <Unplug size={12} /> Ngắt thử
          </Button>
        }
      >
        <div className="flex items-center gap-2">
          {status ? <Badge tone={status.tone}>{status.label}</Badge> : <Badge tone="gray">Chưa có</Badge>}
          <span className="min-w-0 truncate font-mono text-[11px] text-gray-500">{ws.url ?? "—"}</span>
        </div>
      </Section>

      <Section title="Phát sự kiện giả">
        <div className="space-y-2">
          <input
            className={`${inputClass} w-full box-border`}
            list="devtools-ws-events"
            value={eventName}
            onChange={(e) => setEventName(e.target.value)}
            placeholder="Tên sự kiện"
          />
          <datalist id="devtools-ws-events">
            {KNOWN_EVENTS.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <textarea
            className={`${inputClass} box-border h-20 w-full resize-y font-mono`}
            value={payload}
            onChange={(e) => setPayload(e.target.value)}
            spellCheck={false}
          />
          <div className="flex items-center gap-2">
            <Button variant="primary" onClick={handleInject} disabled={!eventName}>
              <Send size={12} /> Gửi vào app
            </Button>
            {payloadError && <span className="text-red-600">{payloadError}</span>}
          </div>
          <p className="m-0 text-[11px] text-gray-400">
            Sự kiện chỉ phát trong tab này (không qua server). Đặt senderId khác user hiện tại để
            thấy toast "người dùng khác cập nhật".
          </p>
        </div>
      </Section>

      <Section
        title={`Nhật ký (${ws.entries.length})`}
        actions={
          <Button
            variant="ghost"
            title="Xóa log"
            onClick={() => wsStore.set((prev) => ({ ...prev, entries: [] }))}
          >
            <Trash2 size={14} />
          </Button>
        }
      >
        {ws.entries.length === 0 ? (
          <Empty>Chưa có sự kiện nào.</Empty>
        ) : (
          <ul className="m-0 list-none p-0">
            {ws.entries.map((e) => {
              const hasData = e.data !== undefined;
              const expanded = expandedId === e.id;
              return (
                <li key={e.id} className="border-0 border-b border-solid border-gray-100">
                  <button
                    type="button"
                    disabled={!hasData}
                    onClick={() => setExpandedId(expanded ? null : e.id)}
                    className={`flex w-full items-center gap-2 border-0 px-1 py-1.5 text-left font-[inherit] text-xs ${
                      hasData ? "cursor-pointer hover:bg-gray-50" : "cursor-default"
                    } ${expanded ? "bg-blue-50" : "bg-transparent"}`}
                  >
                    <Badge tone={KIND_TONES[e.kind]}>{e.kind}</Badge>
                    <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-gray-700">
                      {e.event ?? e.detail ?? ""}
                    </span>
                    <span className="shrink-0 text-gray-400">{formatTime(e.time)}</span>
                  </button>
                  {expanded && (
                    <div className="pb-2">
                      <CodeBlock value={e.data} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Section>
    </div>
  );
}
