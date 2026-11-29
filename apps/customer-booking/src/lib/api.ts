const API_ORIGIN = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000/api"
)
  .trim()
  .replace(/\/+$/, "");

export const CUSTOMER_PORTAL_API = `${API_ORIGIN}/customer-portal`;
