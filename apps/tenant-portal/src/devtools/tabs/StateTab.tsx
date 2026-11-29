import { useEffect, useReducer, useState } from "react";
import type { Query, QueryClient } from "@tanstack/react-query";
import { RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import { useAuthStore } from "../../store/useAuthStore";
import { Badge, Button, CodeBlock, Empty, Section, formatTime } from "../ui";

const DEVTOOLS_PREFIX = "devtools:";

/** Bỏ các hàm (action) khỏi state zustand, chỉ giữ dữ liệu */
function pickData(state: object) {
  return Object.fromEntries(Object.entries(state).filter(([, v]) => typeof v !== "function"));
}

function useQueryCache(queryClient: QueryClient) {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    let frame = 0;
    const unsubscribe = queryClient.getQueryCache().subscribe(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(rerender);
    });
    return () => {
      cancelAnimationFrame(frame);
      unsubscribe();
    };
  }, [queryClient]);
  return queryClient.getQueryCache().getAll();
}

function queryTone(query: Query) {
  if (query.state.fetchStatus === "fetching") return "blue" as const;
  if (query.state.status === "error") return "red" as const;
  if (query.isStale()) return "amber" as const;
  return "green" as const;
}

function queryLabel(query: Query) {
  if (query.state.fetchStatus === "fetching") return "fetching";
  if (query.state.status === "error") return "error";
  if (query.state.status === "pending") return "pending";
  return query.isStale() ? "stale" : "fresh";
}

function StorageList({ storage, name }: { storage: Storage; name: string }) {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const keys = Object.keys(storage).sort();

  const clearAll = () => {
    if (!window.confirm(`Xóa toàn bộ ${name}? (giữ lại cài đặt DevTools)`)) return;
    keys.filter((k) => !k.startsWith(DEVTOOLS_PREFIX)).forEach((k) => storage.removeItem(k));
    rerender();
  };

  return (
    <Section
      title={`${name} (${keys.length})`}
      actions={
        <>
          <Button variant="ghost" title="Đọc lại" onClick={rerender}>
            <RefreshCw size={12} />
          </Button>
          <Button variant="danger" onClick={clearAll} disabled={keys.length === 0}>
            <Trash2 size={12} /> Xóa hết
          </Button>
        </>
      }
    >
      {keys.length === 0 ? (
        <Empty>Trống</Empty>
      ) : (
        <ul className="m-0 list-none p-0">
          {keys.map((key) => {
            const value = storage.getItem(key) ?? "";
            const expanded = expandedKey === key;
            return (
              <li key={key} className="border-0 border-b border-solid border-gray-100">
                <div className="flex items-center gap-2 py-1">
                  <button
                    type="button"
                    onClick={() => setExpandedKey(expanded ? null : key)}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-left font-[inherit] text-xs"
                  >
                    <span className="shrink-0 font-mono font-semibold text-gray-700">{key}</span>
                    <span className="min-w-0 truncate font-mono text-[11px] text-gray-400">
                      {value}
                    </span>
                  </button>
                  <Button
                    variant="ghost"
                    title="Xóa key này"
                    onClick={() => {
                      storage.removeItem(key);
                      rerender();
                    }}
                  >
                    <Trash2 size={12} />
                  </Button>
                </div>
                {expanded && (
                  <div className="pb-2">
                    <CodeBlock value={value} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

export default function StateTab({ queryClient }: { queryClient: QueryClient }) {
  const authState = useAuthStore();
  const queries = useQueryCache(queryClient);
  const [expandedHash, setExpandedHash] = useState<string | null>(null);

  const resetEverything = () => {
    if (!window.confirm("Xóa cache, localStorage, sessionStorage rồi tải lại trang?")) return;
    queryClient.clear();
    for (const storage of [localStorage, sessionStorage]) {
      Object.keys(storage)
        .filter((k) => !k.startsWith(DEVTOOLS_PREFIX))
        .forEach((k) => storage.removeItem(k));
    }
    window.location.reload();
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-2 border-0 border-b border-solid border-gray-200 bg-red-50 p-3">
        <span className="text-red-700">Bắt đầu lại như người dùng mới (sẽ đăng xuất)</span>
        <Button variant="danger" onClick={resetEverything}>
          <RotateCcw size={12} /> Xóa sạch & tải lại
        </Button>
      </div>

      <Section title="Auth store (zustand)">
        <CodeBlock value={pickData(authState)} />
      </Section>

      <Section
        title={`React Query cache (${queries.length})`}
        actions={
          <>
            <Button onClick={() => queryClient.invalidateQueries()}>
              <RefreshCw size={12} /> Làm mới tất cả
            </Button>
            <Button variant="danger" onClick={() => queryClient.clear()}>
              <Trash2 size={12} /> Xóa cache
            </Button>
          </>
        }
      >
        {queries.length === 0 ? (
          <Empty>Cache trống</Empty>
        ) : (
          <ul className="m-0 list-none p-0">
            {queries.map((query) => {
              const expanded = expandedHash === query.queryHash;
              return (
                <li key={query.queryHash} className="border-0 border-b border-solid border-gray-100">
                  <div className="flex items-center gap-2 py-1">
                    <button
                      type="button"
                      onClick={() => setExpandedHash(expanded ? null : query.queryHash)}
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-left font-[inherit] text-xs"
                    >
                      <Badge tone={queryTone(query)}>{queryLabel(query)}</Badge>
                      <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-gray-700">
                        {query.queryHash}
                      </span>
                      <span
                        className="shrink-0 text-gray-400"
                        title="Số component đang dùng query này"
                      >
                        👁 {query.getObserversCount()}
                      </span>
                      {query.state.dataUpdatedAt > 0 && (
                        <span className="shrink-0 text-gray-400">
                          {formatTime(query.state.dataUpdatedAt)}
                        </span>
                      )}
                    </button>
                    <Button
                      variant="ghost"
                      title="Làm mới query này"
                      onClick={() => queryClient.invalidateQueries({ queryKey: query.queryKey, exact: true })}
                    >
                      <RefreshCw size={12} />
                    </Button>
                    <Button
                      variant="ghost"
                      title="Xóa khỏi cache"
                      onClick={() => queryClient.removeQueries({ queryKey: query.queryKey, exact: true })}
                    >
                      <Trash2 size={12} />
                    </Button>
                  </div>
                  {expanded && (
                    <div className="pb-2">
                      {query.state.error && (
                        <p className="m-0 mb-1 text-red-600">{String(query.state.error)}</p>
                      )}
                      <CodeBlock value={query.state.data} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <StorageList storage={localStorage} name="localStorage" />
      <StorageList storage={sessionStorage} name="sessionStorage" />
    </div>
  );
}
