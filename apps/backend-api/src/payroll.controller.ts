import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  HttpStatus,
  HttpException,
} from "@nestjs/common";
import { prisma } from "@salon/database";
import {
  ATTENDANCE_WORK_STATUSES,
  PAYROLL_STATUSES,
  SALARY_ADVANCE_STATUSES,
} from "@salon/shared-types";
import { assertInList } from "./prisma-errors";

@Controller("api/tenants/:tenantId/payrolls")
export class PayrollController {
  // 1. GET ALL PAYROLLS FOR A PERIOD
  @Get()
  async getPayrolls(
    @Param("tenantId") tenantId: string,
    @Query("period") period: string, // YYYY-MM
    @Query("branchId") branchId?: string,
  ) {
    try {
      if (!period) {
        throw new HttpException(
          "period (YYYY-MM) is required",
          HttpStatus.BAD_REQUEST,
        );
      }

      const payrolls = await prisma.employeeMonthlyPayroll.findMany({
        where: {
          tenantId,
          branchId: branchId || undefined,
          salaryPeriod: period,
          deletedAt: null,
        },
        include: {
          staff: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
              avatar: true,
            },
          },
        },
        orderBy: {
          createdAt: "desc",
        },
      });

      return payrolls.map((p) => ({
        id: p.id,
        tenantId: p.tenantId,
        branchId: p.branchId,
        staffId: p.staffId,
        salaryPeriod: p.salaryPeriod,
        baseSalary: Number(p.baseSalary),
        allowance: Number(p.allowance || 0),
        commissionAmount: Number(p.commissionAmount || 0),
        tipAmount: Number(p.tipAmount || 0),
        deductionAmount: Number(p.deductionAmount || 0),
        finalSalary: Number(p.finalSalary),
        status: p.status,
        paidAt: p.paidAt ? p.paidAt.toISOString() : null,
        staff: p.staff,
      }));
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Failed to fetch payrolls: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 2. GENERATE DRAFT PAYROLL FOR PERIOD
  @Post("generate")
  async generatePayroll(
    @Param("tenantId") tenantId: string,
    @Body() body: { period: string; branchId: string },
  ) {
    try {
      const { period, branchId } = body;
      if (!period || !branchId) {
        throw new HttpException(
          "period and branchId are required",
          HttpStatus.BAD_REQUEST,
        );
      }

      // Fetch all staff members assigned to this branch
      const userBranches = await prisma.userBranch.findMany({
        where: {
          branchId,
          deletedAt: null,
          user: {
            tenantId,
            deletedAt: null,
            status: "ACTIVE",
          },
        },
        include: {
          user: true,
        },
      });

      const staffMembers = userBranches.map((ub) => ub.user);
      const generated = [];

      // Period dates for advance lookup
      const [yearStr, monthStr] = period.split("-");
      const year = parseInt(yearStr, 10);
      const month = parseInt(monthStr, 10);
      const startDate = new Date(year, month - 1, 1);
      const endDate = new Date(year, month, 0, 23, 59, 59);

      const staffIds = staffMembers.map((s) => s.id);

      // 1. Bulk query existing payrolls for these staff members
      const existingPayrolls = await prisma.employeeMonthlyPayroll.findMany({
        where: {
          tenantId,
          branchId,
          staffId: { in: staffIds },
          salaryPeriod: period,
          deletedAt: null,
        },
      });

      // 2. Bulk query all approved advances in this period
      const allAdvances = await prisma.salaryAdvance.findMany({
        where: {
          tenantId,
          branchId,
          staffId: { in: staffIds },
          advanceDate: {
            gte: startDate,
            lte: endDate,
          },
          status: "APPROVED",
          deletedAt: null,
        },
      });

      // 3. Bulk query all invoice items for commission in this period
      const allInvoiceItems = await prisma.invoiceItem.findMany({
        where: {
          staffId: { in: staffIds },
          createdAt: {
            gte: startDate,
            lte: endDate,
          },
          invoice: {
            paymentStatus: "PAID",
            deletedAt: null,
          },
        },
      });

      const dataToCreate = [];
      const alreadyCreatedPayrolls = [...existingPayrolls];

      for (const staff of staffMembers) {
        const existing = existingPayrolls.find((ep) => ep.staffId === staff.id);
        if (existing) {
          continue;
        }

        // Sum advances for this staff member in-memory
        const staffAdvances = allAdvances.filter((a) => a.staffId === staff.id);
        const totalAdvances = staffAdvances.reduce(
          (sum, adv) => sum + Number(adv.amount),
          0,
        );

        // Sum commissions for this staff member in-memory
        const staffInvoiceItems = allInvoiceItems.filter(
          (item) => item.staffId === staff.id,
        );
        const totalCommissions = staffInvoiceItems.reduce(
          (sum, item) => sum + Number(item.employeeCommission || 0),
          0,
        );

        const baseSalary = Number(staff.baseSalary || 0);
        const finalSalary = baseSalary + totalCommissions - totalAdvances;

        dataToCreate.push({
          tenantId,
          branchId,
          staffId: staff.id,
          salaryPeriod: period,
          baseSalary,
          allowance: 0,
          commissionAmount: totalCommissions,
          tipAmount: 0,
          deductionAmount: totalAdvances,
          finalSalary: finalSalary > 0 ? finalSalary : 0,
          status: "DRAFT",
        });
      }

      if (dataToCreate.length > 0) {
        await prisma.employeeMonthlyPayroll.createMany({
          data: dataToCreate,
        });

        // Query the newly created payroll records to return them
        const newlyCreated = await prisma.employeeMonthlyPayroll.findMany({
          where: {
            tenantId,
            branchId,
            staffId: { in: dataToCreate.map((d) => d.staffId) },
            salaryPeriod: period,
            deletedAt: null,
          },
        });
        alreadyCreatedPayrolls.push(...newlyCreated);
      }

      return alreadyCreatedPayrolls;
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Failed to generate payroll: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 3. BULK UPDATE PAYROLLS (Auto-save in grid table)
  @Put("bulk")
  async bulkUpdatePayrolls(
    @Param("tenantId") tenantId: string,
    @Body()
    body: {
      payrolls: Array<{
        id: string;
        baseSalary: number;
        allowance: number;
        commissionAmount: number;
        tipAmount: number;
        deductionAmount: number;
        status: string;
      }>;
    },
  ) {
    try {
      const { payrolls } = body;
      if (!Array.isArray(payrolls)) {
        throw new HttpException(
          "payrolls must be an array",
          HttpStatus.BAD_REQUEST,
        );
      }

      for (const p of payrolls) {
        assertInList(p.status, PAYROLL_STATUSES, "Trạng thái bảng lương");
      }

      const updatePromises = payrolls.map((p) => {
        const finalSalary =
          Number(p.baseSalary) +
          Number(p.allowance) +
          Number(p.commissionAmount) +
          Number(p.tipAmount) -
          Number(p.deductionAmount);

        return prisma.employeeMonthlyPayroll.update({
          where: { id: p.id },
          data: {
            baseSalary: p.baseSalary,
            allowance: p.allowance,
            commissionAmount: p.commissionAmount,
            tipAmount: p.tipAmount,
            deductionAmount: p.deductionAmount,
            finalSalary: finalSalary > 0 ? finalSalary : 0,
            status: p.status,
            paidAt: p.status === "PAID" ? new Date() : null,
            updatedAt: new Date(),
          },
        });
      });

      const updated = await Promise.all(updatePromises);
      return { success: true, updatedCount: updated.length };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Failed to bulk update payrolls: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 4. UPDATE SINGLE PAYROLL RECORD
  @Put(":id")
  async updatePayroll(
    @Param("tenantId") tenantId: string,
    @Param("id") id: string,
    @Body()
    body: {
      baseSalary?: number;
      allowance?: number;
      commissionAmount?: number;
      tipAmount?: number;
      deductionAmount?: number;
      status?: string;
    },
  ) {
    try {
      const existing = await prisma.employeeMonthlyPayroll.findUnique({
        where: { id },
      });

      if (!existing || existing.tenantId !== tenantId) {
        throw new HttpException(
          "Payroll record not found",
          HttpStatus.NOT_FOUND,
        );
      }

      const baseSalary =
        body.baseSalary !== undefined
          ? Number(body.baseSalary)
          : Number(existing.baseSalary);
      const allowance =
        body.allowance !== undefined
          ? Number(body.allowance)
          : Number(existing.allowance || 0);
      const commissionAmount =
        body.commissionAmount !== undefined
          ? Number(body.commissionAmount)
          : Number(existing.commissionAmount || 0);
      const tipAmount =
        body.tipAmount !== undefined
          ? Number(body.tipAmount)
          : Number(existing.tipAmount || 0);
      const deductionAmount =
        body.deductionAmount !== undefined
          ? Number(body.deductionAmount)
          : Number(existing.deductionAmount || 0);

      const finalSalary =
        baseSalary + allowance + commissionAmount + tipAmount - deductionAmount;
      const status = assertInList(
        body.status || existing.status,
        PAYROLL_STATUSES,
        "Trạng thái bảng lương",
      );
      const paidAt =
        status === "PAID"
          ? existing.status === "PAID"
            ? existing.paidAt
            : new Date()
          : null;

      return await prisma.employeeMonthlyPayroll.update({
        where: { id },
        data: {
          baseSalary,
          allowance,
          commissionAmount,
          tipAmount,
          deductionAmount,
          finalSalary: finalSalary > 0 ? finalSalary : 0,
          status,
          paidAt,
          updatedAt: new Date(),
        },
      });
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Failed to update payroll: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 5. GET SALARY ADVANCES
  @Get("advances")
  async getAdvances(
    @Param("tenantId") tenantId: string,
    @Query("branchId") branchId?: string,
  ) {
    try {
      const advances = await prisma.salaryAdvance.findMany({
        where: {
          tenantId,
          branchId: branchId || undefined,
          deletedAt: null,
        },
        include: {
          staff: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
              avatar: true,
            },
          },
        },
        orderBy: {
          advanceDate: "desc",
        },
      });

      return advances.map((a) => ({
        id: a.id,
        tenantId: a.tenantId,
        branchId: a.branchId,
        staffId: a.staffId,
        advanceDate: a.advanceDate.toISOString(),
        amount: Number(a.amount),
        status: a.status,
        note: a.note,
        staff: a.staff,
      }));
    } catch (error) {
      throw new HttpException(
        `Failed to fetch advances: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 6. CREATE SALARY ADVANCE
  @Post("advances")
  async createAdvance(
    @Param("tenantId") tenantId: string,
    @Body()
    body: {
      branchId: string;
      staffId: string;
      advanceDate: string; // YYYY-MM-DD
      amount: number;
      status?: string;
      note?: string;
    },
  ) {
    try {
      const { branchId, staffId, advanceDate, amount, status, note } = body;
      if (!branchId || !staffId || !advanceDate || !amount) {
        throw new HttpException(
          "Missing required fields",
          HttpStatus.BAD_REQUEST,
        );
      }

      const normalizedStatus = assertInList(
        status || "PENDING",
        SALARY_ADVANCE_STATUSES,
        "Trạng thái ứng lương",
      );

      const advance = await prisma.salaryAdvance.create({
        data: {
          tenantId,
          branchId,
          staffId,
          advanceDate: new Date(advanceDate),
          amount,
          status: normalizedStatus,
          note: note || null,
        },
        include: {
          staff: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
              avatar: true,
            },
          },
        },
      });

      return {
        ...advance,
        amount: Number(advance.amount),
        advanceDate: advance.advanceDate.toISOString(),
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Failed to create advance: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 7. UPDATE SALARY ADVANCE
  @Put("advances/:id")
  async updateAdvance(
    @Param("tenantId") tenantId: string,
    @Param("id") id: string,
    @Body()
    body: {
      amount?: number;
      status?: string;
      note?: string;
      advanceDate?: string;
    },
  ) {
    try {
      const existing = await prisma.salaryAdvance.findUnique({
        where: { id },
      });

      if (!existing || existing.tenantId !== tenantId) {
        throw new HttpException(
          "Advance record not found",
          HttpStatus.NOT_FOUND,
        );
      }

      const normalizedStatus = assertInList(
        body.status || existing.status,
        SALARY_ADVANCE_STATUSES,
        "Trạng thái ứng lương",
      );

      const updated = await prisma.salaryAdvance.update({
        where: { id },
        data: {
          amount: body.amount !== undefined ? body.amount : existing.amount,
          status: normalizedStatus,
          note: body.note !== undefined ? body.note : existing.note,
          advanceDate: body.advanceDate
            ? new Date(body.advanceDate)
            : existing.advanceDate,
          updatedAt: new Date(),
        },
        include: {
          staff: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
              avatar: true,
            },
          },
        },
      });

      return {
        ...updated,
        amount: Number(updated.amount),
        advanceDate: updated.advanceDate.toISOString(),
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Failed to update advance: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 8. DELETE SALARY ADVANCE (SOFT DELETE)
  @Delete("advances/:id")
  async deleteAdvance(
    @Param("tenantId") tenantId: string,
    @Param("id") id: string,
  ) {
    try {
      const existing = await prisma.salaryAdvance.findUnique({
        where: { id },
      });

      if (!existing || existing.tenantId !== tenantId) {
        throw new HttpException(
          "Advance record not found",
          HttpStatus.NOT_FOUND,
        );
      }

      await prisma.salaryAdvance.update({
        where: { id },
        data: {
          deletedAt: new Date(),
        },
      });

      return { success: true };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Failed to delete advance: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 9. GET ATTENDANCE ANOMALIES
  // Chỉ trả bản ghi bất thường: vắng/nghỉ, đến muộn, về sớm, tăng ca — đủ giờ thì bỏ qua.
  @Get("attendances")
  async getAttendances(
    @Param("tenantId") tenantId: string,
    @Query("branchId") branchId?: string,
    @Query("month") month?: string, // yyyy-MM (tùy chọn)
  ) {
    try {
      let workDateFilter: { gte: Date; lt: Date } | undefined;
      if (month) {
        if (!/^\d{4}-\d{2}$/.test(month)) {
          throw new HttpException(
            "Tháng không hợp lệ (yyyy-MM)",
            HttpStatus.BAD_REQUEST,
          );
        }
        const [y, m] = month.split("-").map(Number);
        workDateFilter = {
          gte: new Date(Date.UTC(y, m - 1, 1)),
          lt: new Date(Date.UTC(y, m, 1)),
        };
      }

      const attendances = await prisma.employeeAttendance.findMany({
        where: {
          tenantId,
          branchId: branchId || undefined,
          workDate: workDateFilter,
          deletedAt: null,
          OR: [
            { workStatus: { not: "PRESENT" } },
            { lateMinutes: { gt: 0 } },
            { earlyLeaveMinutes: { gt: 0 } },
            { overTimeMinutes: { gt: 0 } },
          ],
        },
        include: {
          staff: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
              avatar: true,
            },
          },
          branch: { select: { name: true, brandName: true } },
          tenant: { select: { name: true, brandName: true } },
        },
        orderBy: {
          workDate: "desc",
        },
      });

      return attendances.map((a) => ({
        id: a.id,
        tenantId: a.tenantId,
        branchId: a.branchId,
        staffId: a.staffId,
        workDate: a.workDate.toISOString(),
        checkInAt: a.checkInAt ? a.checkInAt.toISOString() : null,
        checkOutAt: a.checkOutAt ? a.checkOutAt.toISOString() : null,
        workStatus: a.workStatus,
        lateMinutes: a.lateMinutes,
        earlyLeaveMinutes: a.earlyLeaveMinutes,
        overTimeMinutes: a.overTimeMinutes,
        note: a.note,
        staff: a.staff,
        branchName: a.branch.name,
        brandName:
          a.branch.brandName || a.tenant.brandName || a.tenant.name || "",
      }));
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Failed to fetch attendances: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 10. CREATE / UPDATE ATTENDANCE ANOMALY
  @Post("attendances")
  async saveAttendanceAnomaly(
    @Param("tenantId") tenantId: string,
    @Body()
    body: {
      id?: string;
      branchId: string;
      staffId: string;
      workDate: string; // YYYY-MM-DD
      workStatus: string; // ABSENT, LATE, HALFDAY, etc.
      lateMinutes?: number;
      earlyLeaveMinutes?: number;
      note?: string;
    },
  ) {
    try {
      const {
        id,
        branchId,
        staffId,
        workDate,
        workStatus,
        lateMinutes,
        earlyLeaveMinutes,
        note,
      } = body;
      if (!branchId || !staffId || !workDate || !workStatus) {
        throw new HttpException(
          "Missing required fields",
          HttpStatus.BAD_REQUEST,
        );
      }

      assertInList(workStatus, ATTENDANCE_WORK_STATUSES, "Trạng thái chấm công");

      const dateObj = new Date(workDate);

      // Check if anomaly already exists for staff/date
      let attendance;
      if (id) {
        const owned = await prisma.employeeAttendance.findFirst({
          where: { id, tenantId, deletedAt: null },
          select: { id: true },
        });
        if (!owned) {
          throw new HttpException(
            "Không tìm thấy bản ghi chấm công",
            HttpStatus.NOT_FOUND,
          );
        }
        attendance = await prisma.employeeAttendance.update({
          where: { id },
          data: {
            workStatus,
            ...(lateMinutes !== undefined ? { lateMinutes } : {}),
            ...(earlyLeaveMinutes !== undefined
              ? { earlyLeaveMinutes }
              : {}),
            note: note || null,
            updatedAt: new Date(),
          },
          include: {
            staff: {
              select: {
                id: true,
                name: true,
                email: true,
                phone: true,
                avatar: true,
              },
            },
          },
        });
      } else {
        const existing = await prisma.employeeAttendance.findFirst({
          where: {
            tenantId,
            branchId,
            staffId,
            workDate: dateObj,
            deletedAt: null,
          },
        });

        if (existing) {
          attendance = await prisma.employeeAttendance.update({
            where: { id: existing.id },
            data: {
              workStatus,
              ...(lateMinutes !== undefined ? { lateMinutes } : {}),
              ...(earlyLeaveMinutes !== undefined
                ? { earlyLeaveMinutes }
                : {}),
              note: note || null,
              updatedAt: new Date(),
            },
            include: {
              staff: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                  phone: true,
                  avatar: true,
                },
              },
            },
          });
        } else {
          attendance = await prisma.employeeAttendance.create({
            data: {
              tenantId,
              branchId,
              staffId,
              workDate: dateObj,
              workStatus,
              lateMinutes: lateMinutes || 0,
              earlyLeaveMinutes: earlyLeaveMinutes || 0,
              note: note || null,
            },
            include: {
              staff: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                  phone: true,
                  avatar: true,
                },
              },
            },
          });
        }
      }

      return {
        ...attendance,
        workDate: attendance.workDate.toISOString(),
        checkInAt: attendance.checkInAt
          ? attendance.checkInAt.toISOString()
          : null,
        checkOutAt: attendance.checkOutAt
          ? attendance.checkOutAt.toISOString()
          : null,
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Failed to save attendance: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 11. DELETE ATTENDANCE ANOMALY (SOFT DELETE)
  @Delete("attendances/:id")
  async deleteAttendance(
    @Param("tenantId") tenantId: string,
    @Param("id") id: string,
  ) {
    try {
      const existing = await prisma.employeeAttendance.findUnique({
        where: { id },
      });

      if (!existing || existing.tenantId !== tenantId) {
        throw new HttpException(
          "Attendance record not found",
          HttpStatus.NOT_FOUND,
        );
      }

      await prisma.employeeAttendance.update({
        where: { id },
        data: {
          deletedAt: new Date(),
        },
      });

      return { success: true };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Failed to delete attendance: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
