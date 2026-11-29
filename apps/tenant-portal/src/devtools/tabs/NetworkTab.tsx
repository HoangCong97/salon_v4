import { useState } from "react";
import { Copy, Trash2 } from "lucide-react";
import { networkStore, useStore, type NetworkEntry } from "../store";
import { Badge, Button, CodeBlock, Empty, formatTime, inputClass } from "../ui";

function statusTone(entry: NetworkEntry) {
  if (entry.error) return "red" as const;
  if (entry.status === undefined) return "gray" as const;
  if (entry.status >= 400) return "red" as const;
  return "green" as const;
}

function methodTone(method: string) {
  if (method === "GET") return "blue" as const;
  if (method === "DELETE") return "red" as const;
  return "purple" as const;
}

export default function NetworkTab() {
  const entries = useStore(networkStore);
  const [filter, setFilter] = useState("");
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const visible = entries.filter((e) => {
    if (errorsOnly && !e.error && (e.status ?? 0) < 400) return false;
    return !filter || `${e.method} ${e.path}`.toLowerCase().includes(filter.toLowerCase());
  });

  return (
    <div>
      <div className="sticky top-0 z-10 flex items-center gap-2 border-0 border-b border-solid border-gray-200 bg-white p-2">
        <input
          className={`${inputClass} min-w-0 flex-1`}
          placeholder="Lọc theo đường dẫn, method…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <label className="flex cursor-pointer items-center gap-1 whitespace-nowrap text-gray-600">
          <input
            type="checkbox"
            checked={errorsOnly}
            onChange={(e) => setErrorsOnly(e.target.checked)}
          />
          Chỉ lỗi
        </label>
        <Button variant="ghost" title="Xóa log" onClick={() => networkStore.set([])}>
          <Trash2 size={14} />
        </Button>
      </div>

      {visible.length === 0 ? (
        <Empty>Chưa có request nào. Thao tác trên app để xem các lệnh gọi API.</Empty>
      ) : (
        <ul className="m-0 list-none p-0">
          {visible.map((e) => {
            const expanded = expandedId === e.id;
            return (
              <li key={e.id} className="border-0 border-b border-solid border-gray-100">
                <button
                  type="button"
                  onClick={() => setExpandedId(expanded ? null : e.id)}
                  className={`flex w-full cursor-pointer items-center gap-2 border-0 px-2 py-1.5 text-left font-[inherit] text-xs ${
                    expanded ? "bg-blue-50" : "bg-transparent hover:bg-gray-50"
                  }`}
                >
                  <Badge tone={methodTone(e.method)}>{e.method}</Badge>
                  <Badge tone={statusTone(e)}>{e.error ? "ERR" : e.status ?? "…"}</Badge>
                  <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-gray-700">
                    {e.path}
                  </span>
                  {e.simulated && <Badge tone="amber">SIM</Badge>}
                  <span className="w-14 shrink-0 text-right text-gray-400">
                    {e.duration !== undefined ? `${e.duration}ms` : ""}
                  </span>
                  <span className="shrink-0 text-gray-400">{formatTime(e.startedAt)}</span>
                </button>

                {expanded && (
                  <div className="space-y-2 bg-gray-50 p-2">
                    <div className="flex items-start gap-2">
                      <span className="min-w-0 flex-1 break-all font-mono text-[11px]">{e.url}</span>
                      <Button
                        variant="ghost"
                        title="Sao chép URL"
                        onClick={() => navigator.clipboard?.writeText(e.url)}
                      >
                        <Copy size={12} />
                      </Button>
                    </div>
                    {e.simulated && <p className="m-0 text-amber-700">Giả lập: {e.simulated}</p>}
                    {e.error && <p className="m-0 text-red-600">Lỗi: {e.error}</p>}
                    {e.requestBody && (
                      <div>
                        <div className="mb-1 font-semibold text-gray-500">Request body</div>
                        <CodeBlock value={e.requestBody} />
                      </div>
                    )}
                    <div>
                      <div className="mb-1 font-semibold text-gray-500">Response</div>
                      <CodeBlock value={e.responseBody} />
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
