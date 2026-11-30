import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { JwtModule } from "@nestjs/jwt";
import { AppController } from "./app.controller";
import { AppService } from "./app.service";
import { SuperAdminController } from "./super-admin.controller";
import { BranchController } from "./branch.controller";
import { ServiceController } from "./service.controller";
import { InventoryController } from "./inventory.controller";
import { AuthController } from "./auth.controller";
import { ServiceCategoryController } from "./service-category.controller";
import { StaffController } from "./staff.controller";
import { ShiftsController } from "./shifts.controller";
import { AttendanceController } from "./attendance.controller";
import { TurnsController } from "./turns.controller";
import { InvoiceController } from "./invoice.controller";
import { TenantSubscriptionController } from "./tenant-subscription.controller";
import { ImportEngineModule } from "./import-engine/import-engine.module";
import { CustomerController } from "./customer.controller";
import { BookingController } from "./booking.controller";
import { PayrollController } from "./payroll.controller";
import { CustomerPortalController } from "./customer-portal.controller";
import { DashboardController } from "./dashboard.controller";
import { NotificationModule } from "./notification.module";
import { SystemController } from "./system.controller";
import { ReportsController } from "./reports.controller";
import { AuthGuard } from "./security/auth.guard";
import { SafeExceptionFilter } from "./security/safe-exception.filter";
import { getJwtSecret } from "./security/auth";

@Module({
  imports: [
    JwtModule.register({ global: true, secret: getJwtSecret() }),
    ImportEngineModule,
    NotificationModule,
  ],
  controllers: [
    AppController,
    SuperAdminController,
    BranchController,
    ServiceController,
    InventoryController,
    AuthController,
    ServiceCategoryController,
    StaffController,
    ShiftsController,
    AttendanceController,
    TurnsController,
    InvoiceController,
    TenantSubscriptionController,
    CustomerController,
    BookingController,
    PayrollController,
    CustomerPortalController,
    DashboardController,
    SystemController,
    ReportsController,
  ],
  providers: [
    AppService,
    // Mọi route yêu cầu đăng nhập trừ khi gắn @Public(); kiểm tra cả trạng thái tạm ngưng
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: SafeExceptionFilter },
  ],
})
export class AppModule {}
