import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Loader2,
} from "lucide-react";
import { useAuthStore } from "../../../store/useAuthStore";
import { api } from "../../../utils/apiClient";
import { queryKeys } from "../../../utils/queryKeys";

interface DayAttendance {
  checkInAt: string | null;
  checkOutAt: string | null;
  workStatus: string;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  overTimeMinutes: number;
  note: string | null;
}

interface MonthDay {
  date: string; // yyyy-MM-dd
  shift: {
    shiftName: string;
    startTime: string;
    endTime: string;
    isOff: boolean;
  };
  attendance: DayAttendance | null;
}

interface MonthResponse {
  month: string;
  today: string;
  days: MonthDay[];
}

type DayKind =
  | "ok"
  | "issue"
  | "overtime"
  | "absent"
  | "off"
  | "pending"
  | "future";

// Màu chấm theo trạng thái ngày — dùng chung cho lịch và chú giải
const KIND_STYLE: Record<DayKind, { dot: string; label: string }> = {
  ok: { dot: "bg-[var(--color-primary)]", label: "Đủ giờ" },
  issue: { dot: "bg-[var(--color-warning)]", label: "Muộn / về sớm" },
  overtime: { dot: "bg-[var(--color-success)]", label: "Tăng ca" },
  absent: { dot: "bg-[var(--color-danger)]", label: "Vắng / không chấm" },
  off: {
    dot: "border-2 border-solid border-[var(--text-muted)] bg-transparent",
    label: "Nghỉ",
  },
  pending: { dot: "bg-[var(--text-muted)]", label: "Chưa chấm" },
  future: { dot: "", label: "" },
};

const OFF_STATUSES = ["LEAVE", "SICK"];

// Bản ghi quản lý nhập tay (không có giờ vào/ra)
const MANUAL_STATUS_LABELS: Record<string, string> = {
  ABSENT: "Vắng mặt",
  LEAVE: "Nghỉ phép",
  SICK: "Nghỉ bệnh",
};

function getDayKind(day: MonthDay, today: string): DayKind {
  const att = day.attendance;
  if (att?.checkInAt) {
    if (att.lateMinutes > 0 || att.earlyLeaveMinutes > 0) return "issue";
    // Quên check-out ở ngày đã qua cũng tính là bất thường
    if (!att.checkOutAt && day.date < today) return "issue";
    if (att.overTimeMinutes > 0) return "overtime";
    return "ok";
  }
  if (att && OFF_STATUSES.includes(att.workStatus)) return "off";
  if (att?.workStatus === "ABSENT") return "absent";
  if (day.shift.isOff) return "off";
  if (day.date > today) return "future";
  if (day.date === today) return "pending";
  return "absent";
}

const formatClock = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleTimeString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Ho_Chi_Minh",
      })
    : "--:--";

const formatMinutes = (mins: number) => {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} phút`;
  return m > 0 ? `${h} giờ ${m} phút` : `${h} giờ`;
};

const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const DAY_NAMES = [
  "Chủ Nhật",
  "Thứ 2",
  "Thứ 3",
  "Thứ 4",
  "Thứ 5",
  "Thứ 6",
  "Thứ 7",
];

/**
 * Lịch sử chấm công trong tháng của chính nhân viên: chấm màu theo ngày,
 * bấm vào ngày để xem ca và giờ đến/về.
 */
export default function MyAttendanceCalendar() {
  const currentTenantId = useAuthStore((s) => s.currentTenantId);
  const currentBranchId = useAuthStore((s) => s.currentBranchId);

  const [month, setMonth] = useState(() =>
    new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 7),
  );
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery<MonthResponse>({
    queryKey: queryKeys.attendance.me(
      currentTenantId!,
      currentBranchId!,
      month,
    ),
    queryFn: () =>
      api.get(
        `/tenants/${currentTenantId}/attendance/me?branchId=${currentBranchId}&month=${month}`,
      ),
    enabled: !!currentTenantId && !!currentBranchId,
  });

  // Mặc định chọn hôm nay nếu đang xem tháng hiện tại, không thì ngày đầu tháng
  useEffect(() => {
    if (!data) return;
    setSelectedDate((prev) =>
      prev && prev.startsWith(data.month)
        ? prev
        : data.today.startsWith(data.month)
          ? data.today
          : (data.days[0]?.date ?? null),
    );
  }, [data]);

  const shiftMonth = (delta: number) => {
    const [y, m] = month.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1 + delta, 1));
    setMonth(d.toISOString().slice(0, 7));
  };

  const [year, monthNum] = month.split("-").map(Number);
  const firstWeekday =
    (new Date(Date.UTC(year, monthNum - 1, 1)).getUTCDay() + 6) % 7; // T2 = 0
  const today = data?.today ?? "";
  const days = data?.days ?? [];

  // Tóm tắt tháng (chỉ tính ngày đã qua / hôm nay)
  const summary = days.reduce(
    (acc, day) => {
      const kind = getDayKind(day, today);
      const att = day.attendance;
      if (att?.checkInAt) acc.worked++;
      if (att && att.lateMinutes > 0) {
        acc.lateCount++;
        acc.lateMinutes += att.lateMinutes;
      }
      if (att && att.earlyLeaveMinutes > 0) {
        acc.earlyCount++;
        acc.earlyMinutes += att.earlyLeaveMinutes;
      }
      if (att) acc.overTimeMinutes += att.overTimeMinutes;
      if (kind === "absent") acc.absent++;
      return acc;
    },
    {
      worked: 0,
      lateCount: 0,
      lateMinutes: 0,
      earlyCount: 0,
      earlyMinutes: 0,
      overTimeMinutes: 0,
      absent: 0,
    },
  );

  const selected = days.find((d) => d.date === selectedDate);
  const selectedKind = selected ? getDayKind(selected, today) : null;

  return (
    <div className="card flex flex-col gap-3">
      {/* Tiêu đề + chuyển tháng */}
      <div className="flex items-center justify-between">
        <h3 className="card-title m-0 flex items-center gap-1.5 text-[14px]">
          <CalendarCheck size={16} className="text-[var(--color-primary)]" />
          Lịch sử chấm công
        </h3>
        <div className="flex items-center">
          <button
            type="button"
            aria-label="Tháng trước"
            onClick={() => shiftMonth(-1)}
            className="flex h-11 w-11 items-center justify-center rounded-lg border-0 bg-transparent p-0 font-[inherit] text-[var(--text-secondary)] active:bg-[var(--bg-hover,#f1f5f9)]"
          >
            <ChevronLeft size={18} />
          </button>
          <span className="min-w-[72px] text-center text-[14px] font-semibold">
            {String(monthNum).padStart(2, "0")}/{year}
          </span>
          <button
            type="button"
            aria-label="Tháng sau"
            onClick={() => shiftMonth(1)}
            className="flex h-11 w-11 items-center justify-center rounded-lg border-0 bg-transparent p-0 font-[inherit] text-[var(--text-secondary)] active:bg-[var(--bg-hover,#f1f5f9)]"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8">
          <Loader2
            className="animate-spin text-[var(--color-primary)]"
            size={20}
          />
        </div>
      ) : error ? (
        <p className="m-0 py-6 text-center text-[13px] text-[var(--color-danger)]">
          {(error as Error).message || "Không tải được lịch sử chấm công"}
        </p>
      ) : (
        <>
          {/* Tóm tắt tháng */}
          <div className="grid grid-cols-2 gap-2 text-[12px]">
            <SummaryItem label="Ngày đi làm" value={`${summary.worked} ngày`} />
            <SummaryItem
              label="Vắng / không chấm"
              value={`${summary.absent} ngày`}
              tone={summary.absent > 0 ? "danger" : undefined}
            />
            <SummaryItem
              label="Đến muộn"
              value={
                summary.lateCount > 0
                  ? `${summary.lateCount} lần · ${formatMinutes(summary.lateMinutes)}`
                  : "Không"
              }
              tone={summary.lateCount > 0 ? "warning" : undefined}
            />
            <SummaryItem
              label="Về sớm"
              value={
                summary.earlyCount > 0
                  ? `${summary.earlyCount} lần · ${formatMinutes(summary.earlyMinutes)}`
                  : "Không"
              }
              tone={summary.earlyCount > 0 ? "warning" : undefined}
            />
            <SummaryItem
              label="Tăng ca"
              value={
                summary.overTimeMinutes > 0
                  ? formatMinutes(summary.overTimeMinutes)
                  : "Không"
              }
              tone={summary.overTimeMinutes > 0 ? "success" : undefined}
            />
          </div>

          {/* Lưới lịch tháng */}
          <div>
            <div className="grid grid-cols-7 pb-1 text-center text-[11px] font-semibold text-[var(--text-secondary)]">
              {WEEKDAYS.map((w) => (
                <span
                  key={w}
                  className={w === "CN" ? "text-[var(--color-danger)]" : ""}
                >
                  {w}
                </span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: firstWeekday }).map((_, i) => (
                <span key={`pad-${i}`} />
              ))}
              {days.map((day) => {
                const kind = getDayKind(day, today);
                const isSelected = day.date === selectedDate;
                const isToday = day.date === today;
                return (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() => setSelectedDate(day.date)}
                    className={`flex h-11 flex-col items-center justify-center gap-1 rounded-lg border-0 p-0 font-[inherit] text-[13px] ${
                      isSelected
                        ? "bg-[var(--color-primary-light)] font-bold text-[var(--color-primary)]"
                        : "bg-transparent text-[var(--text-primary)]"
                    } ${isToday && !isSelected ? "font-bold text-[var(--color-primary)]" : ""} ${
                      kind === "future" ? "opacity-50" : ""
                    }`}
                  >
                    <span>{Number(day.date.slice(8))}</span>
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${KIND_STYLE[kind].dot}`}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Chú giải */}
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[var(--text-secondary)]">
            {(["ok", "issue", "overtime", "absent", "off"] as DayKind[]).map(
              (k) => (
                <span key={k} className="flex items-center gap-1">
                  <span
                    className={`h-2 w-2 rounded-full ${KIND_STYLE[k].dot}`}
                  />
                  {KIND_STYLE[k].label}
                </span>
              ),
            )}
          </div>

          {/* Chi tiết ngày đang chọn */}
          {selected && (
            <DayDetail day={selected} kind={selectedKind!} today={today} />
          )}
        </>
      )}
    </div>
  );
}

function SummaryItem({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "warning" | "danger" | "success";
}) {
  const color =
    tone === "warning"
      ? "text-[var(--color-warning)]"
      : tone === "danger"
        ? "text-[var(--color-danger)]"
        : tone === "success"
          ? "text-[var(--color-success)]"
          : "text-[var(--text-primary)]";
  return (
    <div className="flex flex-col rounded-lg bg-[var(--bg-secondary,#f8fafc)] px-2.5 py-2">
      <span className="text-[var(--text-secondary)]">{label}</span>
      <span className={`font-semibold ${color}`}>{value}</span>
    </div>
  );
}

function DayDetail({
  day,
  kind,
  today,
}: {
  day: MonthDay;
  kind: DayKind;
  today: string;
}) {
  const [y, m, d] = day.date.split("-").map(Number);
  const weekday = DAY_NAMES[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  const att = day.attendance;

  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-solid border-[var(--border-color)] px-3 py-2.5 text-[13px]">
      <div className="flex items-center justify-between">
        <span className="font-semibold">
          {weekday}, {String(d).padStart(2, "0")}/{String(m).padStart(2, "0")}
        </span>
        {KIND_STYLE[kind].label && (
          <span className="flex items-center gap-1 text-[12px] text-[var(--text-secondary)]">
            <span className={`h-2 w-2 rounded-full ${KIND_STYLE[kind].dot}`} />
            {KIND_STYLE[kind].label}
          </span>
        )}
      </div>

      <span className="text-[var(--text-secondary)]">
        Ca:{" "}
        {day.shift.isOff
          ? "Nghỉ"
          : `${day.shift.shiftName} ${day.shift.startTime}–${day.shift.endTime}`}
      </span>

      {att?.checkInAt ? (
        <>
          <span>
            Đến <b>{formatClock(att.checkInAt)}</b>
            {att.lateMinutes > 0 && (
              <span className="text-[var(--color-warning)]">
                {" "}
                (muộn {formatMinutes(att.lateMinutes)})
              </span>
            )}
          </span>
          <span>
            Về <b>{formatClock(att.checkOutAt)}</b>
            {!att.checkOutAt && day.date < today && (
              <span className="text-[var(--color-warning)]">
                {" "}
                (quên check-out)
              </span>
            )}
            {att.earlyLeaveMinutes > 0 && (
              <span className="text-[var(--color-warning)]">
                {" "}
                (về sớm {formatMinutes(att.earlyLeaveMinutes)})
              </span>
            )}
            {att.overTimeMinutes > 0 && (
              <span className="text-[var(--color-success)]">
                {" "}
                (tăng ca {formatMinutes(att.overTimeMinutes)})
              </span>
            )}
          </span>
        </>
      ) : (
        <span className="text-[var(--text-secondary)]">
          {att && MANUAL_STATUS_LABELS[att.workStatus]
            ? MANUAL_STATUS_LABELS[att.workStatus]
            : kind === "future"
              ? "Chưa tới ngày"
              : kind === "pending"
                ? "Hôm nay chưa check-in"
                : kind === "off"
                  ? "Ngày nghỉ"
                  : "Không có dữ liệu chấm công"}
        </span>
      )}

      {att?.note && (
        <span className="text-[12px] text-[var(--text-secondary)]">
          Ghi chú: {att.note}
        </span>
      )}
    </div>
  );
}
