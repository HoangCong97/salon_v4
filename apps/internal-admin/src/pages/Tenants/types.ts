export interface TenantData {
  id: string;
  name: string;
  owner: string; // maps to ownerName in database
  phone: string;
  email: string;
  plan: string; // plan code (e.g. "FREE", "BASIC", "PLUS", "PREMIUM")
  branchesCount: number;
  createdAt: string;
  status: "ACTIVE" | "SUSPENDED" | "PENDING";
  address: string;
  planName?: string;
  /** TRIAL | ACTIVE | EXPIRED (EXPIRED do backend tính theo planExpiresAt) */
  planStatus?: string;
  planExpiresAt?: string | null;
}

export interface TenantInvoice {
  id: string;
  planName: string;
  amount: number;
  date: string;
  status: "PAID" | "PENDING" | "OVERDUE" | "CANCELLED";
  paymentMethod: string | null;
}

export interface CreatedCredentials {
  salonName: string;
  phone: string;
  ownerLoginId: string;
  password: string;
}

/** Số ngày còn lại của gói; null = không thời hạn */
export function planDaysLeft(t: Pick<TenantData, "planExpiresAt">): number | null {
  if (!t.planExpiresAt) return null;
  return Math.ceil((new Date(t.planExpiresAt).getTime() - Date.now()) / 86_400_000);
}

/** Lấy 2 chữ cái đại diện từ tên salon (bỏ qua ký tự nối như &, -) */
export function getInitials(name: string): string {
  const words = name.match(/[A-Za-zÀ-ỹ0-9]+/g) ?? [];
  const first = words[0];
  const second = words[1];
  if (first && second) {
    return `${first[0] ?? ""}${second[0] ?? ""}`.toUpperCase();
  }
  if (first) {
    return first.slice(0, 2).toUpperCase();
  }
  return "SL";
}

export interface PlanData {
  id: string;
  name: string;
  code: string;
  price: number;
  maxBranches: number;
  maxStaff: number;
  features: string[];
}
