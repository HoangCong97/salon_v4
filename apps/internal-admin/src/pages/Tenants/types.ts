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

/** Số ngày còn lại của gói; null = không thời hạn */
export function planDaysLeft(t: Pick<TenantData, "planExpiresAt">): number | null {
  if (!t.planExpiresAt) return null;
  return Math.ceil((new Date(t.planExpiresAt).getTime() - Date.now()) / 86_400_000);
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
