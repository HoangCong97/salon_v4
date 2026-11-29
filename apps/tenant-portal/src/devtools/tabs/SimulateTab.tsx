import React from "react";
import { Monitor, RotateCcw, Smartphone } from "lucide-react";
import { resetSettings, settingsStore, useStore, type DevSettings } from "../store";
import { Button, Section, inputClass } from "../ui";

const update = (patch: Partial<DevSettings>) =>
  settingsStore.set((prev) => ({ ...prev, ...patch }));

function Segmented<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: React.ReactNode }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="inline-flex overflow-hidden rounded-md border border-solid border-gray-300">
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`flex cursor-pointer items-center gap-1 border-0 border-l border-solid border-gray-300 px-2.5 py-1 font-[inherit] text-xs first:border-l-0 ${
              active ? "bg-blue-600 font-semibold text-white" : "bg-white text-gray-700 hover:bg-gray-50"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="mb-3 last:mb-0">
      <div className="mb-1 font-medium text-gray-700">{label}</div>
      {children}
      {hint && <p className="m-0 mt-1 text-[11px] text-gray-400">{hint}</p>}
    </div>
  );
}

export default function SimulateTab() {
  const s = useStore(settingsStore);

  return (
    <div>
      <div className="flex items-center justify-between gap-2 border-0 border-b border-solid border-gray-200 bg-amber-50 p-3">
        <span className="text-amber-800">
          Cài đặt giả lập được giữ lại sau khi tải lại trang.
        </span>
        <Button onClick={resetSettings}>
          <RotateCcw size={12} /> Tắt hết
        </Button>
      </div>

      <Section title="Giao diện">
        <Row
          label="Bố cục"
          hint="Ép giao diện không phụ thuộc độ rộng cửa sổ. Lưu ý: các class responsive (md:, lg:) vẫn theo cửa sổ thật."
        >
          <Segmented
            value={s.layout}
            onChange={(layout) => update({ layout })}
            options={[
              { value: "auto", label: "Tự động" },
              { value: "mobile", label: <><Smartphone size={12} /> Mobile</> },
              { value: "desktop", label: <><Monitor size={12} /> Desktop</> },
            ]}
          />
        </Row>
        {s.layout === "mobile" && (
          <Row label="Độ rộng khung điện thoại">
            <Segmented
              value={s.mobileWidth}
              onChange={(mobileWidth) => update({ mobileWidth })}
              options={[
                { value: 360, label: "360" },
                { value: 375, label: "375" },
                { value: 390, label: "390" },
                { value: 430, label: "430" },
              ]}
            />
          </Row>
        )}
      </Section>

      <Section title="Mạng (API)">
        <Row label="Độ trễ thêm" hint="Dùng để kiểm tra trạng thái loading, skeleton, chống bấm 2 lần.">
          <Segmented
            value={s.delayMs}
            onChange={(delayMs) => update({ delayMs })}
            options={[
              { value: 0, label: "Không" },
              { value: 300, label: "300ms" },
              { value: 1000, label: "1s" },
              { value: 3000, label: "3s" },
              { value: 8000, label: "8s" },
            ]}
          />
        </Row>
        <Row label="Tỉ lệ lỗi 500" hint="Request bị chọn sẽ không tới server mà nhận về lỗi 500 giả.">
          <Segmented
            value={s.failRate}
            onChange={(failRate) => update({ failRate })}
            options={[
              { value: 0, label: "0%" },
              { value: 10, label: "10%" },
              { value: 50, label: "50%" },
              { value: 100, label: "100%" },
            ]}
          />
        </Row>
        <Row label="Mất mạng" hint="Mọi request API báo lỗi 'Failed to fetch' như khi rớt mạng.">
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={s.offline}
              onChange={(e) => update({ offline: e.target.checked })}
            />
            Giả lập offline
          </label>
        </Row>
        <Row
          label="Chỉ áp dụng cho đường dẫn chứa"
          hint="Để trống = áp dụng cho mọi API. Ví dụ: /invoices"
        >
          <input
            className={`${inputClass} box-border w-full font-mono`}
            value={s.pathFilter}
            onChange={(e) => update({ pathFilter: e.target.value })}
            placeholder="/api/tenants/…"
          />
        </Row>
      </Section>
    </div>
  );
}
