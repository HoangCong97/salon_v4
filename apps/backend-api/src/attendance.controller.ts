import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  Req,
  HttpStatus,
  HttpException,
} from "@nestjs/common";
import { Request } from "express";
import { prisma } from "@salon/database";
import { AuthPayload } from "./security/auth";
import { NotificationGateway } from "./notification.gateway";

type AuthRequest = Request & { auth?: AuthPayload };

/** Ngày hôm nay theo giờ VN, dạng yyyy-MM-dd */
function vnTodayStr(): string {
  return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().split("T")[0];
}

/** "08:30" của ngày dateStr theo giờ VN -> Date (UTC) */
function vnTime(dateStr: string, hhmm: string): Date {
  return new Date(`${dateStr}T${hhmm}:00+07:00`);
}

function diffMinutes(later: Date, earlier: Date): number {
  return Math.max(0, Math.floor((later.getTime() - earlier.getTime()) / 60000));
}

function serialize(a: {
  id: string;
  workDate: Date;
  checkInAt: Date | null;
  checkOutAt: Date | null;
  workStatus: string;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  overTimeMinutes: number;
}) {
  return {
    id: a.id,
    workDate: a.workDate.toISOString().split("T")[0],
    checkInAt: a.checkInAt ? a.checkInAt.toISOString() : null,
    checkOutAt: a.checkOutAt ? a.checkOutAt.toISOString() : null,
    workStatus: a.workStatus,
    lateMinutes: a.lateMinutes,
    earlyLeaveMinutes: a.earlyLeaveMinutes,
    overTimeMinutes: a.overTimeMinutes,
  };
}

/**
 * Chấm công của chính nhân viên đang đăng nhập (check-in / check-out).
 * Nhân viên lấy từ token, không nhận staffId từ client.
 */
@Controller("api/tenants/:tenantId/attendance")
export class AttendanceController {
  constructor(private readonly notificationGateway: NotificationGateway) {}

  /** Nhân viên đang đăng nhập + giờ mở/đóng cửa của chi nhánh họ thuộc về */
  private async resolveStaffBranch(
    tenantId: string,
    branchId: string | undefined,
    req: AuthRequest,
  ) {
    const staffId = req.auth?.sub;
    if (!staffId || req.auth?.kind !== "staff") {
      throw new HttpException("Chỉ dành cho nhân viên", HttpStatus.FORBIDDEN);
    }
    if (!branchId) {
      throw new HttpException("Thiếu chi nhánh", HttpStatus.BAD_REQUEST);
    }

    const branch = await prisma.branch.findFirst({
      where: {
        id: branchId,
        tenantId,
        deletedAt: null,
        userBranches: { some: { userId: staffId, deletedAt: null } },
      },
      select: { openTime: true, closeTime: true },
    });
    if (!branch) {
      throw new HttpException(
        "Bạn không thuộc chi nhánh này",
        HttpStatus.FORBIDDEN,
      );
    }
    return { staffId, branch };
  }

  /**
   * Ca trực hôm nay của nhân viên tại chi nhánh: theo lịch trực nếu đã xếp,
   * chưa xếp thì mặc định giờ mở/đóng cửa chi nhánh.
   */
  private async resolveToday(
    tenantId: string,
    branchId: string | undefined,
    req: AuthRequest,
  ) {
    const { staffId, branch } = await this.resolveStaffBranch(
      tenantId,
      branchId,
      req,
    );

    const todayStr = vnTodayStr();
    const workDate = new Date(`${todayStr}T00:00:00.000Z`);

    const [shift, attendance] = await Promise.all([
      prisma.employeeShift.findFirst({
        where: { tenantId, branchId, staffId, workDate, deletedAt: null },
      }),
      prisma.employeeAttendance.findFirst({
        where: { tenantId, branchId, staffId, workDate, deletedAt: null },
      }),
    ]);

    const hasShiftTimes = !!shift && !shift.isOff && !!shift.startTime && !!shift.endTime;
    const todayShift = {
      shiftName: hasShiftTimes ? shift!.shiftName || "Ca trực" : "Cả Ngày",
      startTime: hasShiftTimes ? shift!.startTime! : branch.openTime,
      endTime: hasShiftTimes ? shift!.endTime! : branch.closeTime,
      isOff: !!shift?.isOff,
    };

    return { staffId, todayStr, workDate, todayShift, attendance };
  }

  // Lịch sử chấm công trong tháng của chính mình (mọi ngày, kể cả ngày đủ giờ)
  @Get("me")
  async getMyMonth(
    @Param("tenantId") tenantId: string,
    @Query("branchId") branchId: string,
    @Query("month") month: string, // yyyy-MM
    @Req() req: AuthRequest,
  ) {
    try {
      if (!month || !/^\d{4}-\d{2}$/.test(month)) {
        throw new HttpException(
          "Tháng không hợp lệ (yyyy-MM)",
          HttpStatus.BAD_REQUEST,
        );
      }
      const { staffId, branch } = await this.resolveStaffBranch(
        tenantId,
        branchId,
        req,
      );

      const [y, m] = month.split("-").map(Number);
      const start = new Date(Date.UTC(y, m - 1, 1));
      const end = new Date(Date.UTC(y, m, 1));
      const where = {
        tenantId,
        branchId,
        staffId,
        workDate: { gte: start, lt: end },
        deletedAt: null,
      };
      const [shifts, attendances] = await Promise.all([
        prisma.employeeShift.findMany({ where }),
        prisma.employeeAttendance.findMany({ where }),
      ]);
      const dayKey = (d: Date) => d.toISOString().split("T")[0];
      const shiftByDay = new Map(shifts.map((s) => [dayKey(s.workDate), s]));
      const attByDay = new Map(
        attendances.map((a) => [dayKey(a.workDate), a]),
      );

      const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const days = [];
      for (let d = 1; d <= daysInMonth; d++) {
        const date = `${month}-${String(d).padStart(2, "0")}`;
        const shift = shiftByDay.get(date);
        const hasTimes =
          !!shift && !shift.isOff && !!shift.startTime && !!shift.endTime;
        const att = attByDay.get(date);
        days.push({
          date,
          // Chưa xếp ca = cả ngày theo giờ mở/đóng cửa chi nhánh
          shift: {
            shiftName: hasTimes ? shift!.shiftName || "Ca trực" : "Cả Ngày",
            startTime: hasTimes ? shift!.startTime! : branch.openTime,
            endTime: hasTimes ? shift!.endTime! : branch.closeTime,
            isOff: !!shift?.isOff,
          },
          attendance: att ? { ...serialize(att), note: att.note } : null,
        });
      }

      return { month, today: vnTodayStr(), days };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Lỗi tải lịch sử chấm công: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // Ca và trạng thái chấm công hôm nay của chính mình
  @Get("today")
  async getToday(
    @Param("tenantId") tenantId: string,
    @Query("branchId") branchId: string,
    @Req() req: AuthRequest,
  ) {
    try {
      const { todayStr, todayShift, attendance } = await this.resolveToday(
        tenantId,
        branchId,
        req,
      );
      return {
        workDate: todayStr,
        shift: todayShift,
        attendance: attendance?.checkInAt ? serialize(attendance) : null,
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Lỗi tải chấm công: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post("check-in")
  async checkIn(
    @Param("tenantId") tenantId: string,
    @Body() body: { branchId?: string },
    @Req() req: AuthRequest,
  ) {
    try {
      const { staffId, todayStr, workDate, todayShift, attendance } =
        await this.resolveToday(tenantId, body?.branchId, req);
      const branchId = body.branchId!;

      if (todayShift.isOff) {
        throw new HttpException(
          "Hôm nay bạn được xếp nghỉ, không cần chấm công",
          HttpStatus.BAD_REQUEST,
        );
      }
      if (attendance?.checkInAt) {
        throw new HttpException("Hôm nay bạn đã check-in", HttpStatus.CONFLICT);
      }

      const now = new Date();
      const lateMinutes = diffMinutes(now, vnTime(todayStr, todayShift.startTime));
      const data = {
        checkInAt: now,
        checkOutAt: null,
        workStatus: lateMinutes > 0 ? "LATE" : "PRESENT",
        lateMinutes,
        earlyLeaveMinutes: 0,
        overTimeMinutes: 0,
      };

      // Có bản ghi nhập tay trước (vd. nghỉ phép) mà nhân viên vẫn đến làm → ghi đè bằng giờ thực tế
      const saved = attendance
        ? await prisma.employeeAttendance.update({
            where: { id: attendance.id },
            data,
          })
        : await prisma.employeeAttendance.create({
            data: { tenantId, branchId, staffId, workDate, ...data },
          });

      this.notificationGateway.broadcastToTenant(tenantId, "attendance.updated", {
        branchId,
        senderId: staffId,
      });
      return serialize(saved);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Lỗi check-in: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post("check-out")
  async checkOut(
    @Param("tenantId") tenantId: string,
    @Body() body: { branchId?: string },
    @Req() req: AuthRequest,
  ) {
    try {
      const { staffId, todayStr, todayShift, attendance } =
        await this.resolveToday(tenantId, body?.branchId, req);

      if (!attendance?.checkInAt) {
        throw new HttpException(
          "Bạn chưa check-in hôm nay",
          HttpStatus.BAD_REQUEST,
        );
      }
      if (attendance.checkOutAt) {
        throw new HttpException("Hôm nay bạn đã check-out", HttpStatus.CONFLICT);
      }

      const now = new Date();
      const shiftEnd = vnTime(todayStr, todayShift.endTime);
      const earlyLeaveMinutes = diffMinutes(shiftEnd, now);
      const overTimeMinutes = diffMinutes(now, shiftEnd);
      const workStatus =
        attendance.lateMinutes > 0
          ? "LATE"
          : earlyLeaveMinutes > 0
            ? "EARLY_OUT"
            : "PRESENT";

      const saved = await prisma.employeeAttendance.update({
        where: { id: attendance.id },
        data: { checkOutAt: now, earlyLeaveMinutes, overTimeMinutes, workStatus },
      });

      this.notificationGateway.broadcastToTenant(tenantId, "attendance.updated", {
        branchId: body.branchId,
        senderId: staffId,
      });
      return serialize(saved);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Lỗi check-out: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
