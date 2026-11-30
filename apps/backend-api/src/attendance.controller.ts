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

  /**
   * Ca trực hôm nay của nhân viên tại chi nhánh: theo lịch trực nếu đã xếp,
   * chưa xếp thì mặc định giờ mở/đóng cửa chi nhánh.
   */
  private async resolveToday(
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
