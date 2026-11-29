import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  Headers,
  HttpStatus,
  HttpException,
} from "@nestjs/common";
import { prisma } from "@salon/database";
import { hashPassword, withoutPassword } from "./security/password";
import { NotificationGateway } from "./notification.gateway";
import { cleanPhone, isUniqueViolation } from "./prisma-errors";

const DUPLICATE_PHONE = "Số điện thoại này đã thuộc về khách hàng khác trong salon";

/** Kiểm tra SĐT đã có khách khác (chưa xóa) trong salon dùng chưa */
async function assertPhoneAvailable(tenantId: string, phone: string | null, exceptId?: string) {
  if (!phone) return;
  const taken = await prisma.customer.findFirst({
    where: { tenantId, phone, deletedAt: null, id: exceptId ? { not: exceptId } : undefined },
    select: { id: true },
  });
  if (taken) throw new HttpException(DUPLICATE_PHONE, HttpStatus.CONFLICT);
}

@Controller("api/tenants/:tenantId/customers")
export class CustomerController {
  constructor(private readonly notificationGateway: NotificationGateway) {}

  // 1. GET ALL CUSTOMERS FOR TENANT (OPTIONAL BRANCH FILTER)
  @Get()
  async getCustomers(
    @Param("tenantId") tenantId: string,
    @Query("branchId") branchId?: string,
  ) {
    try {
      const whereClause: any = {
        tenantId,
        deletedAt: null,
      };

      if (branchId) {
        whereClause.OR = [
          { branchId: branchId },
          { branchId: null }, // Include tenant-wide global customers too
        ];
      }

      const customers = await prisma.customer.findMany({
        where: whereClause,
        orderBy: {
          createdAt: "desc",
        },
      });

      return customers.map(withoutPassword);
    } catch (error) {
      throw new HttpException(
        `Failed to fetch customers: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 2. CREATE NEW CUSTOMER
  @Post()
  async createCustomer(
    @Param("tenantId") tenantId: string,
    @Headers("x-user-id") senderId: string,
    @Body()
    body: {
      name: string;
      phone?: string;
      email?: string;
      password?: string;
      credibilityScore?: number;
      branchId?: string;
    },
  ) {
    try {
      if (!body.name) {
        throw new HttpException(
          "Customer name is required",
          HttpStatus.BAD_REQUEST,
        );
      }

      const phone = cleanPhone(body.phone);
      await assertPhoneAvailable(tenantId, phone);

      const created = await prisma.customer.create({
        data: {
          tenantId,
          branchId: body.branchId || null,
          name: body.name,
          phone,
          email: body.email || null,
          password: body.password ? await hashPassword(body.password) : null,
          credibilityScore:
            body.credibilityScore !== undefined
              ? Number(body.credibilityScore)
              : 100,
        },
      });

      this.notificationGateway.broadcastToTenant(
        tenantId,
        "customers.updated",
        { branchId: created.branchId, senderId },
      );

      return withoutPassword(created);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if (isUniqueViolation(error, "phone")) {
        throw new HttpException(DUPLICATE_PHONE, HttpStatus.CONFLICT);
      }
      throw new HttpException(
        `Failed to create customer: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 3. UPDATE CUSTOMER
  @Put(":id")
  async updateCustomer(
    @Param("tenantId") tenantId: string,
    @Param("id") id: string,
    @Headers("x-user-id") senderId: string,
    @Body()
    body: {
      name: string;
      phone?: string;
      email?: string;
      password?: string;
      credibilityScore?: number;
      branchId?: string;
    },
  ) {
    try {
      if (!body.name) {
        throw new HttpException(
          "Customer name is required",
          HttpStatus.BAD_REQUEST,
        );
      }

      // Ensure customer exists and belongs to tenant
      const existing = await prisma.customer.findFirst({
        where: { id, tenantId, deletedAt: null },
      });

      if (!existing) {
        throw new HttpException("Customer not found", HttpStatus.NOT_FOUND);
      }

      const phone = cleanPhone(body.phone);
      await assertPhoneAvailable(tenantId, phone, id);

      const updated = await prisma.customer.update({
        where: { id },
        data: {
          name: body.name,
          branchId: body.branchId || null,
          phone,
          email: body.email ?? null,
          password:
            body.password === undefined
              ? undefined
              : body.password
                ? await hashPassword(body.password)
                : null,
          credibilityScore:
            body.credibilityScore !== undefined
              ? Number(body.credibilityScore)
              : undefined,
          updatedAt: new Date(),
        },
      });

      this.notificationGateway.broadcastToTenant(
        tenantId,
        "customers.updated",
        { branchId: updated.branchId, senderId },
      );

      return withoutPassword(updated);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if (isUniqueViolation(error, "phone")) {
        throw new HttpException(DUPLICATE_PHONE, HttpStatus.CONFLICT);
      }
      throw new HttpException(
        `Failed to update customer: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 4. SOFT DELETE CUSTOMER
  @Delete(":id")
  async deleteCustomer(
    @Param("tenantId") tenantId: string,
    @Param("id") id: string,
    @Headers("x-user-id") senderId: string,
  ) {
    try {
      // Ensure customer exists and belongs to tenant
      const existing = await prisma.customer.findFirst({
        where: { id, tenantId, deletedAt: null },
      });

      if (!existing) {
        throw new HttpException(
          "Customer not found or already deleted",
          HttpStatus.NOT_FOUND,
        );
      }

      await prisma.customer.update({
        where: { id },
        data: {
          deletedAt: new Date(),
        },
      });

      this.notificationGateway.broadcastToTenant(
        tenantId,
        "customers.updated",
        { branchId: existing.branchId, senderId },
      );

      return { success: true, message: "Customer deleted successfully" };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Failed to delete customer: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
