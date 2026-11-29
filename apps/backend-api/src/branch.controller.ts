import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  HttpStatus,
  HttpException,
} from "@nestjs/common";
import { prisma } from "@salon/database";
import { assertPlanQuota } from "./saas-plan";
import { deleteOldFile } from "./file-utils";

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Giờ mở/đóng cửa phải đúng dạng HH:mm và giờ mở trước giờ đóng */
function validateOpeningHours(openTime?: string, closeTime?: string) {
  for (const value of [openTime, closeTime]) {
    if (value && !TIME_PATTERN.test(value)) {
      throw new HttpException(
        `Giờ không hợp lệ: ${value} (định dạng HH:mm)`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }
  if (openTime && closeTime && openTime >= closeTime) {
    throw new HttpException(
      "Giờ mở cửa phải trước giờ đóng cửa",
      HttpStatus.BAD_REQUEST,
    );
  }
}

@Controller("api/tenants/:tenantId/branches")
export class BranchController {
  // 1. GET ALL BRANCHES FOR TENANT
  @Get()
  async getBranches(@Param("tenantId") tenantId: string) {
    try {
      return await prisma.branch.findMany({
        where: {
          tenantId,
          deletedAt: null,
        },
        orderBy: {
          createdAt: "asc",
        },
      });
    } catch (error) {
      throw new HttpException(
        `Failed to fetch branches: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 2. CREATE NEW BRANCH
  @Post()
  async createBranch(
    @Param("tenantId") tenantId: string,
    @Body()
    body: {
      name: string;
      phone?: string;
      email?: string;
      address?: string;
      brandName?: string;
      slogan?: string;
      logoUrl?: string;
      bannerUrl?: string;
      hotline?: string;
      fanpageUrl?: string;
      instagramUrl?: string;
      tiktokUrl?: string;
      websiteUrl?: string;
      bankId?: string | null;
      bankAccount?: string | null;
      bankAccountName?: string | null;
      openTime?: string;
      closeTime?: string;
    },
  ) {
    try {
      if (!body.name) {
        throw new HttpException(
          "Branch name is required",
          HttpStatus.BAD_REQUEST,
        );
      }
      validateOpeningHours(body.openTime, body.closeTime);
      await assertPlanQuota(tenantId, "branches");

      return await prisma.branch.create({
        data: {
          tenantId,
          name: body.name,
          phone: body.phone || null,
          email: body.email || null,
          address: body.address || null,
          brandName: body.brandName || null,
          slogan: body.slogan || null,
          logoUrl: body.logoUrl || null,
          bannerUrl: body.bannerUrl || null,
          hotline: body.hotline || null,
          fanpageUrl: body.fanpageUrl || null,
          instagramUrl: body.instagramUrl || null,
          tiktokUrl: body.tiktokUrl || null,
          websiteUrl: body.websiteUrl || null,
          bankId: body.bankId || null,
          bankAccount: body.bankAccount || null,
          bankAccountName: body.bankAccountName || null,
          ...(body.openTime ? { openTime: body.openTime } : {}),
          ...(body.closeTime ? { closeTime: body.closeTime } : {}),
        },
      });
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Failed to create branch: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 3. UPDATE BRANCH
  @Put(":id")
  async updateBranch(
    @Param("tenantId") tenantId: string,
    @Param("id") id: string,
    @Body()
    body: {
      name: string;
      phone?: string;
      email?: string;
      address?: string;
      brandName?: string;
      slogan?: string;
      logoUrl?: string;
      bannerUrl?: string;
      hotline?: string;
      fanpageUrl?: string;
      instagramUrl?: string;
      tiktokUrl?: string;
      websiteUrl?: string;
      bankId?: string | null;
      bankAccount?: string | null;
      bankAccountName?: string | null;
      openTime?: string;
      closeTime?: string;
    },
  ) {
    try {
      if (!body.name) {
        throw new HttpException(
          "Branch name is required",
          HttpStatus.BAD_REQUEST,
        );
      }
      validateOpeningHours(body.openTime, body.closeTime);

      // Ensure branch exists and belongs to this tenant
      const existing = await prisma.branch.findFirst({
        where: { id, tenantId, deletedAt: null },
      });

      if (!existing) {
        throw new HttpException("Branch not found", HttpStatus.NOT_FOUND);
      }

      if (body.logoUrl !== undefined && body.logoUrl !== existing.logoUrl) {
        await deleteOldFile(existing.logoUrl);
      }
      if (
        body.bannerUrl !== undefined &&
        body.bannerUrl !== existing.bannerUrl
      ) {
        await deleteOldFile(existing.bannerUrl);
      }

      return await prisma.branch.update({
        where: { id },
        data: {
          name: body.name,
          phone: body.phone ?? null,
          email: body.email ?? null,
          address: body.address ?? null,
          brandName: body.brandName ?? null,
          slogan: body.slogan ?? null,
          logoUrl: body.logoUrl ?? null,
          bannerUrl: body.bannerUrl ?? null,
          hotline: body.hotline ?? null,
          fanpageUrl: body.fanpageUrl ?? null,
          instagramUrl: body.instagramUrl ?? null,
          tiktokUrl: body.tiktokUrl ?? null,
          websiteUrl: body.websiteUrl ?? null,
          ...(body.bankId !== undefined ? { bankId: body.bankId || null } : {}),
          ...(body.bankAccount !== undefined
            ? { bankAccount: body.bankAccount || null }
            : {}),
          ...(body.bankAccountName !== undefined
            ? { bankAccountName: body.bankAccountName || null }
            : {}),
          ...(body.openTime ? { openTime: body.openTime } : {}),
          ...(body.closeTime ? { closeTime: body.closeTime } : {}),
          updatedAt: new Date(),
        },
      });
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Failed to update branch: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // 4. SOFT DELETE BRANCH
  @Delete(":id")
  async deleteBranch(
    @Param("tenantId") tenantId: string,
    @Param("id") id: string,
  ) {
    try {
      // Ensure branch exists and belongs to this tenant
      const existing = await prisma.branch.findFirst({
        where: { id, tenantId, deletedAt: null },
      });

      if (!existing) {
        throw new HttpException(
          "Branch not found or already deleted",
          HttpStatus.NOT_FOUND,
        );
      }

      await prisma.branch.update({
        where: { id },
        data: {
          deletedAt: new Date(),
        },
      });

      return { success: true, message: "Branch deleted successfully" };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        `Failed to delete branch: ${(error as any).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
