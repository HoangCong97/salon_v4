import React from "react";
import { AttendanceAnomaly } from "../types";

interface AttendanceDetailTableProps {
  attendances: AttendanceAnomaly[];
  year: number;
  month: number; // 0-11
}

// Bản ghi không có giờ vào/ra (nhập tay): hiển thị trạng thái thay cho giờ
const STATUS_LABELS: Record<string, string> = {
  ABSENT: "Vắng mặt",
  LEAVE: "Nghỉ phép",
  SICK: "Nghỉ bệnh",
  LATE: "Đi muộn",
  EARLY_OUT: "Về sớm",
};

const formatTime = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleTimeString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Ho_Chi_Minh",
      })
    : "";

const formatMinutes = (mins: number) => {
  if (!mins) return "";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h} giờ ${m > 0 ? `${m} phút` : ""}`.trim() : `${m} phút`;
};

/**
 * Bảng chấm công trong tháng: chỉ liệt kê ngày có đến muộn / về sớm / tăng ca
 * hoặc vắng, nghỉ — nhân viên đủ giờ không hiển thị.
 */
export const AttendanceDetailTable: React.FC<AttendanceDetailTableProps> = ({
  attendances,
  year,
  month,
}) => {
  const monthLabel = `${String(month + 1).padStart(2, "0")}/${year}`;
  const rows = [...attendances].sort(
    (a, b) =>
      a.workDate.localeCompare(b.workDate) ||
      a.staff.name.localeCompare(b.staff.name, "vi"),
  );

  const cellStyle: React.CSSProperties = {
    padding: "10px 12px",
    fontSize: "13px",
    whiteSpace: "nowrap",
  };
  const minuteCell = (mins: number, color: string): React.ReactNode =>
    mins > 0 ? (
      <span style={{ color, fontWeight: 600 }}>{formatMinutes(mins)}</span>
    ) : null;

  return (
    <div className="card" style={{ padding: 0, overflow: "hidden" }}>
      <div
        style={{
          padding: "14px 16px",
          borderBottom: "1px solid var(--border-color)",
          fontWeight: 600,
          fontSize: "14px",
        }}
      >
        Chi tiết chấm công tháng {monthLabel}
        <span
          style={{
            marginLeft: "8px",
            fontWeight: 400,
            fontSize: "12px",
            color: "var(--text-secondary)",
          }}
        >
          (nhân viên đủ giờ không hiển thị)
        </span>
      </div>

      {rows.length === 0 ? (
        <p
          style={{
            padding: "32px 16px",
            textAlign: "center",
            color: "var(--text-secondary)",
            fontSize: "13px",
            margin: 0,
          }}
        >
          Chưa có dữ liệu
        </p>
      ) : (
        <div
          className="data-table-container"
          style={{ border: "none", boxShadow: "none", borderRadius: 0 }}
        >
          <table className="data-table">
            <thead>
              <tr>
                {[
                  "Thương hiệu",
                  "Chi nhánh",
                  "Tháng",
                  "Nhân viên",
                  "Ngày",
                  "Thời gian đến",
                  "Thời gian về",
                  "Đến muộn",
                  "Về sớm",
                  "Tăng ca",
                ].map((h) => (
                  <th key={h} style={cellStyle}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((att) => {
                const [y, m, d] = att.workDate.split("T")[0].split("-");
                const checkIn = formatTime(att.checkInAt);
                return (
                  <tr key={att.id}>
                    <td style={cellStyle}>{att.brandName}</td>
                    <td style={cellStyle}>{att.branchName}</td>
                    <td style={cellStyle}>{`${m}/${y}`}</td>
                    <td style={{ ...cellStyle, fontWeight: 600 }}>
                      {att.staff.name}
                    </td>
                    <td style={cellStyle}>{`${d}/${m}/${y}`}</td>
                    <td style={cellStyle}>
                      {checkIn || (
                        <span style={{ color: "var(--text-secondary)" }}>
                          {STATUS_LABELS[att.workStatus] || ""}
                        </span>
                      )}
                    </td>
                    <td style={cellStyle}>{formatTime(att.checkOutAt)}</td>
                    <td style={cellStyle}>
                      {minuteCell(att.lateMinutes, "var(--color-warning)")}
                    </td>
                    <td style={cellStyle}>
                      {minuteCell(att.earlyLeaveMinutes, "hsl(24, 95%, 45%)")}
                    </td>
                    <td style={cellStyle}>
                      {minuteCell(att.overTimeMinutes, "var(--color-success)")}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
