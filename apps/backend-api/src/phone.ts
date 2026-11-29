/** "+84 971.218.625" / "84971218625" → "0971218625"; không phải SĐT thì giữ nguyên */
export function normalizePhone(value: string): string {
  const digits = value.replace(/[\s.\-()]/g, "");
  if (!/^\+?\d{9,12}$/.test(digits)) return value;
  return digits.replace(/^\+?84/, "0");
}
