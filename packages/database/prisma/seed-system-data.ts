import { PrismaClient, Prisma } from "@prisma/client";
import * as bcrypt from "bcryptjs";
import { randomBytes } from "crypto";

/**
 * Dữ liệu trước đây được viết cứng (mock) trong internal-admin & tenant-portal:
 * cấu hình tích hợp, nhật ký hệ thống, thông báo.
 *
 * Chạy lại nhiều lần vẫn an toàn: chỉ thêm khi chưa có, không ghi đè cấu hình đã lưu.
 * Chạy riêng: pnpm --filter @salon/database exec tsx prisma/seed-system-data.ts
 */

const SETTINGS: Record<string, Prisma.InputJsonValue> = {
  sms: {
    provider: "Twilio",
    sid: "AC8a9b2d71f481a5c9d64b3",
    token: "twilio-dev-token-0000",
    sender: "+1234567890",
  },
  email: {
    provider: "SendGrid",
    apiKey: "SG.8c9b2f3a.7d81a9f1_e5",
    senderEmail: "no-reply@salonapp.com",
    senderName: "SALON SaaS Notification",
  },
  payment: {
    gateway: "VNPAY",
    tmnCode: "SALON001",
    hashSecret: "vnpay-dev-hash-secret-0000",
    redirectUrl: "https://api.salonapp.com/v1/payments/ipn",
  },
  // Tài khoản nhận tiền mua gói SaaS (bankId theo mã VietQR)
  bank: {
    bankId: "vietinbank",
    bankName: "Ngân hàng Công thương Việt Nam (VietinBank)",
    accountNumber: "1023456789",
    accountName: "CONG TY CO PHAN TECH SALON",
  },
};

// Tài khoản nhận chuyển khoản ở POS trước đây lấy từ .env / giá trị mặc định chung
const DEFAULT_BRANCH_BANK = {
  bankId: "MB",
  bankAccount: "0973666999",
  bankAccountName: "HOANG CONG",
};

const AUDIT_LOGS: Prisma.AuditLogCreateManyInput[] = [
  {
    createdAt: new Date("2026-06-23T10:30:15Z"),
    actor: "Hoàng Admin",
    role: "Super Admin",
    action: "Duyệt thanh toán hóa đơn INV-2026-001",
    ip: "14.226.15.98",
    status: "SUCCESS",
    path: "POST /v1/billing/invoices/INV-2026-001/approve",
    payload: { invoiceId: "INV-2026-001", approvedBy: "Hoàng Admin", mrrAmount: 4794000 },
  },
  {
    createdAt: new Date("2026-06-23T10:15:22Z"),
    actor: "Hệ thống",
    role: "Cron Job",
    action: "Đồng bộ hóa doanh thu ngày chi nhánh (sal_daily_branch_revenue)",
    ip: "127.0.0.1",
    status: "SUCCESS",
    path: "INTERNAL /jobs/sync-daily-revenue",
    payload: { syncedDate: "2026-06-22", branchesProcessed: 5 },
  },
  {
    createdAt: new Date("2026-06-23T09:44:01Z"),
    actor: "Thế Anh (Manager)",
    role: "Manager",
    action: "Thay đổi cấu hình SMS OTP API Twilio",
    ip: "27.72.105.14",
    status: "WARN",
    path: "PATCH /v1/settings/sms",
    payload: { updatedFields: ["sender"], oldSender: "+1200000000", newSender: "+1234567890" },
  },
  {
    createdAt: new Date("2026-06-23T08:12:45Z"),
    actor: "Khách vãng lai",
    role: "Guest",
    action: "Đăng nhập sai mật khẩu quá 5 lần (Tài khoản: tocviet@gmail.com)",
    ip: "113.161.45.19",
    status: "FAILED",
    path: "POST /v1/auth/login",
    payload: { email: "tocviet@gmail.com", reason: "Wrong Password", attempts: 5 },
  },
];

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);

const ADMIN_NOTIFICATIONS: Prisma.NotificationCreateManyInput[] = [
  {
    type: "tenant.created",
    message: "Salon 'HairStar' đăng ký dùng thử mới.",
    isRead: false,
    createdAt: minutesAgo(5),
  },
  {
    type: "tenant.buy-plan",
    message: "Yêu cầu nâng cấp gói Pro của Salon 'VinaHair' cần duyệt.",
    isRead: false,
    createdAt: minutesAgo(60),
  },
  {
    type: "invoice.approved",
    message: "Thanh toán gia hạn thành công từ 'BeautySalon'.",
    isRead: true,
    createdAt: minutesAgo(300),
  },
];

const isHash = (value: string | null) => !!value && /^\$2[aby]\$\d{2}\$/.test(value);

/** Băm mọi mật khẩu còn lưu dạng chữ thường (nhân viên & khách hàng) */
async function hashPlaintextPasswords(prisma: PrismaClient) {
  const users = await prisma.user.findMany({
    where: { password: { not: "" } },
    select: { id: true, password: true },
  });
  let count = 0;
  for (const u of users.filter((u) => !isHash(u.password))) {
    await prisma.user.update({
      where: { id: u.id },
      data: { password: await bcrypt.hash(u.password, 10) },
    });
    count++;
  }

  const customers = await prisma.customer.findMany({
    where: { password: { not: null } },
    select: { id: true, password: true },
  });
  for (const c of customers.filter((c) => c.password && !isHash(c.password))) {
    await prisma.customer.update({
      where: { id: c.id },
      data: { password: await bcrypt.hash(c.password!, 10) },
    });
    count++;
  }
  if (count > 0) console.log(`🔐 Đã băm ${count} mật khẩu dạng chữ thường.`);
}

/**
 * Tạo tài khoản Super Admin nếu chưa có. Mật khẩu lấy từ SUPER_ADMIN_PASSWORD,
 * nếu không có thì sinh ngẫu nhiên và in ra một lần duy nhất.
 */
async function seedSuperAdmin(prisma: PrismaClient) {
  const username = (process.env.SUPER_ADMIN_USERNAME || "admin").toLowerCase();
  if (await prisma.sysAdmin.findUnique({ where: { username } })) return;

  const password = process.env.SUPER_ADMIN_PASSWORD || randomBytes(9).toString("base64url");
  await prisma.sysAdmin.create({
    data: {
      username,
      name: "Super Admin",
      passwordHash: await bcrypt.hash(password, 10),
    },
  });
  console.log(`👤 Đã tạo Super Admin: ${username}`);
  if (!process.env.SUPER_ADMIN_PASSWORD) {
    console.log(`   Mật khẩu tạm (chỉ hiện một lần): ${password}`);
  }
}

export async function seedSystemData(prisma: PrismaClient) {
  console.log("🌱 Seeding system data (settings, audit logs, notifications)...");

  for (const [key, value] of Object.entries(SETTINGS)) {
    await prisma.systemSetting.upsert({
      where: { key },
      create: { key, value },
      update: {},
    });
  }

  if ((await prisma.auditLog.count()) === 0) {
    await prisma.auditLog.createMany({ data: AUDIT_LOGS });
  }

  if ((await prisma.notification.count({ where: { tenantId: null } })) === 0) {
    await prisma.notification.createMany({ data: ADMIN_NOTIFICATIONS });
  }

  // Chi nhánh chưa khai báo tài khoản ngân hàng dùng tài khoản POS mặc định trước đây
  await prisma.branch.updateMany({
    where: { bankAccount: null },
    data: DEFAULT_BRANCH_BANK,
  });

  // Mỗi salon chưa có thông báo nào sẽ nhận một thông báo chào mừng
  const tenants = await prisma.tenant.findMany({
    where: { deletedAt: null, notifications: { none: {} } },
    select: { id: true, name: true },
  });
  if (tenants.length > 0) {
    await prisma.notification.createMany({
      data: tenants.map((t) => ({
        tenantId: t.id,
        type: "system.welcome",
        message: `Chào mừng ${t.name} đến với SALON SaaS! Bấm vào biểu tượng chuông để xem các cập nhật mới.`,
        createdAt: minutesAgo(30),
      })),
    });
  }

  await seedSuperAdmin(prisma);
  await hashPlaintextPasswords(prisma);

  console.log("✅ System data seeded.");
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("prisma/seed-system-data.ts")) {
  const prisma = new PrismaClient();
  seedSystemData(prisma)
    .catch((e) => {
      console.error("❌ Seeding system data failed:", e);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}
