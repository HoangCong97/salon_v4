import { PrismaClient, Prisma } from "@prisma/client";
import * as bcrypt from "bcryptjs";
import { randomBytes } from "crypto";

/**
 * Dữ liệu hệ thống cho mọi môi trường: gói SaaS, quyền chuẩn, Super Admin,
 * thông báo chào mừng, băm mật khẩu còn sót.
 * Kèm "dữ liệu mẫu" (cấu hình tích hợp giả, nhật ký & thông báo mẫu, tài khoản
 * ngân hàng mặc định cho chi nhánh) — chỉ dùng cho dev, tắt bằng `--no-sample`.
 *
 * Chạy lại nhiều lần vẫn an toàn: chỉ thêm khi chưa có, không ghi đè cấu hình đã lưu.
 * Chạy riêng:
 *   pnpm --filter @salon/database db:seed:system                 # dev, có dữ liệu mẫu
 *   pnpm --filter @salon/database db:seed:system -- --no-sample  # môi trường thật
 * Dữ liệu mẫu cũng tắt khi SEED_SAMPLE_DATA=false hoặc NODE_ENV=production.
 */

type PlanSeed = Prisma.SaasPlanCreateInput & { code: string };

// Gói dịch vụ SaaS mặc định (maxBranches/maxStaff = -1: không giới hạn)
const SAAS_PLANS: PlanSeed[] = [
  {
    name: "Gói Basic",
    code: "BASIC",
    price: 199000,
    maxBranches: 1,
    maxStaff: 5,
    features: [
      "Đặt lịch trực tuyến cơ bản",
      "Báo cáo doanh thu ngày",
      "Phân quyền Nhân viên/Khách hàng",
    ],
  },
  {
    name: "Gói Plus",
    code: "PLUS",
    price: 349000,
    maxBranches: 2,
    maxStaff: 15,
    features: [
      "Tất cả tính năng gói Basic",
      "Báo cáo doanh thu chi tiết",
      "Quản lý ca kíp và tua làm thợ",
      "Hóa đơn & Bán hàng POS cơ bản",
      "SMS OTP thông báo",
    ],
  },
  {
    name: "Gói Premium",
    code: "PREMIUM",
    price: 799000,
    maxBranches: -1,
    maxStaff: -1,
    features: [
      "Tất cả tính năng gói Plus",
      "Cấu hình hoa hồng và lương thợ nâng cao",
      "Báo cáo chuyên sâu & biểu đồ phân tích",
      "Quản lý thẻ dịch vụ trả trước",
      "Hỗ trợ kỹ thuật 24/7 riêng biệt",
    ],
  },
];

// Quyền chuẩn dùng cho phân quyền động theo vai trò
const STANDARD_PERMISSIONS = [
  {
    slug: "booking.view",
    groupName: "Lịch hẹn",
    name: "Xem lịch hẹn",
    description: "Xem danh sách lịch hẹn",
  },
  {
    slug: "booking.create",
    groupName: "Lịch hẹn",
    name: "Tạo lịch hẹn",
    description: "Cho phép đặt lịch hẹn mới",
  },
  {
    slug: "booking.edit",
    groupName: "Lịch hẹn",
    name: "Sửa lịch hẹn",
    description: "Cho phép chỉnh sửa lịch hẹn",
  },
  {
    slug: "booking.delete",
    groupName: "Lịch hẹn",
    name: "Xóa lịch hẹn",
    description: "Cho phép hủy/xóa lịch hẹn",
  },

  {
    slug: "pos.view",
    groupName: "Bán hàng POS",
    name: "Truy cập POS",
    description: "Cho phép truy cập màn hình bán hàng POS",
  },
  {
    slug: "invoice.view",
    groupName: "Hóa đơn",
    name: "Xem hóa đơn",
    description: "Xem lịch sử danh sách hóa đơn",
  },
  {
    slug: "invoice.create",
    groupName: "Hóa đơn",
    name: "Tạo hóa đơn",
    description: "Tạo và in hóa đơn thanh toán",
  },

  {
    slug: "customer.view",
    groupName: "Khách hàng",
    name: "Xem khách hàng",
    description: "Xem danh sách khách hàng",
  },
  {
    slug: "customer.manage",
    groupName: "Khách hàng",
    name: "Quản lý khách hàng",
    description: "Thêm, sửa, xóa khách hàng",
  },

  {
    slug: "service.view",
    groupName: "Dịch vụ",
    name: "Xem dịch vụ",
    description: "Xem danh mục và bảng giá dịch vụ",
  },
  {
    slug: "service.manage",
    groupName: "Dịch vụ",
    name: "Quản lý dịch vụ",
    description: "Thêm, sửa, xóa dịch vụ",
  },

  {
    slug: "inventory.view",
    groupName: "Kho hàng",
    name: "Xem kho hàng",
    description: "Xem số lượng tồn kho sản phẩm",
  },
  {
    slug: "inventory.manage",
    groupName: "Kho hàng",
    name: "Quản lý kho hàng",
    description: "Nhập, xuất, điều chỉnh kho hàng",
  },

  {
    slug: "staff.view",
    groupName: "Nhân sự",
    name: "Xem nhân sự",
    description: "Xem danh sách thông tin nhân viên",
  },
  {
    slug: "staff.manage",
    groupName: "Nhân sự",
    name: "Quản lý nhân sự",
    description: "Thêm, sửa, xóa và cấu hình lương nhân viên",
  },

  {
    slug: "shift.view",
    groupName: "Lịch trực",
    name: "Xem lịch trực ca",
    description: "Xem lịch ca kíp của nhân viên",
  },
  {
    slug: "shift.manage",
    groupName: "Lịch trực",
    name: "Phân ca xếp lịch",
    description: "Xếp lịch làm việc và chấm công",
  },

  {
    slug: "report.view",
    groupName: "Báo cáo",
    name: "Xem báo cáo",
    description: "Xem báo cáo thống kê doanh thu và hoạt động",
  },

  {
    slug: "branch.view",
    groupName: "Chi nhánh",
    name: "Xem chi nhánh",
    description: "Xem danh sách chi nhánh",
  },
  {
    slug: "branch.manage",
    groupName: "Chi nhánh",
    name: "Quản lý chi nhánh",
    description: "Thêm, sửa, cấu hình chi nhánh",
  },
];

/**
 * Gói SaaS + quyền chuẩn — cần có trên mọi môi trường, kể cả DB trống.
 * Mặc định không ghi đè giá/giới hạn gói đã có (Super Admin có thể đã sửa);
 * `overwritePlans: true` dùng cho seed dev để đưa gói về giá trị mẫu.
 */
export async function seedSystemConfig(
  prisma: PrismaClient,
  { overwritePlans = false }: { overwritePlans?: boolean } = {},
) {
  const [freePlan, basicPlan, premiumPlan] = await Promise.all(
    SAAS_PLANS.map((plan) => {
      const { code, ...data } = plan;
      return prisma.saasPlan.upsert({
        where: { code },
        create: plan,
        update: overwritePlans ? data : {},
      });
    }),
  );

  const dbPermissions = [];
  for (const p of STANDARD_PERMISSIONS) {
    const existing = await prisma.permission.findFirst({ where: { slug: p.slug } });
    dbPermissions.push(
      existing
        ? await prisma.permission.update({
            where: { id: existing.id },
            data: { groupName: p.groupName, name: p.name, description: p.description },
          })
        : await prisma.permission.create({ data: p }),
    );
  }

  console.log(`✅ Gói SaaS (${SAAS_PLANS.length}) & quyền chuẩn (${dbPermissions.length}) đã sẵn sàng.`);
  return { freePlan, basicPlan, premiumPlan, dbPermissions };
}

// ── Dữ liệu mẫu (chỉ nạp khi sample = true) ─────────────────────────────
// Thông tin tích hợp giả lập — môi trường thật tự nhập ở Super Admin › Cài đặt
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

/** Dữ liệu mẫu cho dev — không chạy trên môi trường thật */
async function seedSampleData(prisma: PrismaClient) {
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
  console.log("🧪 Đã nạp dữ liệu mẫu (cấu hình tích hợp, nhật ký, thông báo, tài khoản ngân hàng chi nhánh).");
}

export async function seedSystemData(
  prisma: PrismaClient,
  { sample = true }: { sample?: boolean } = {},
) {
  console.log(`🌱 Seeding system data${sample ? " + dữ liệu mẫu" : " (không có dữ liệu mẫu)"}...`);

  await seedSystemConfig(prisma);
  if (sample) await seedSampleData(prisma);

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
  const sample = !(
    process.argv.includes("--no-sample") ||
    process.env.SEED_SAMPLE_DATA === "false" ||
    process.env.NODE_ENV === "production"
  );
  seedSystemData(prisma, { sample })
    .catch((e) => {
      console.error("❌ Seeding system data failed:", e);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}
