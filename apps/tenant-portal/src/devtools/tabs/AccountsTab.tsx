import { useState } from "react";
import { LogIn } from "lucide-react";
import { useAuthStore } from "../../store/useAuthStore";
import { Badge, Button, Section } from "../ui";

/**
 * Tài khoản có sẵn trong seed (packages/database/prisma/seed.ts), mật khẩu mặc định 123456.
 * Chỉ nằm trong Dev Tools nên không xuất hiện ở bản production.
 */
const SEED_ACCOUNTS = [
  { label: "Chủ Salon (Admin)", tenantRef: "0971218625", loginId: "0971218625" },
  { label: "Nhân viên (Mobile)", tenantRef: "0971218625", loginId: "tien.le" },
];
const SEED_PASSWORD = "123456";

export default function AccountsTab() {
  const user = useAuthStore((s) => s.user);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loginAs = async (account: (typeof SEED_ACCOUNTS)[number]) => {
    setPending(account.loginId);
    setError(null);
    try {
      const store = useAuthStore.getState();
      if (store.user) store.logout();
      await store.login(account.tenantRef, account.loginId, SEED_PASSWORD, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPending(null);
    }
  };

  return (
    <div>
      <Section title="Đang đăng nhập">
        {user ? (
          <div className="flex items-center gap-2">
            <Badge tone="green">{user.role}</Badge>
            <span className="font-medium text-gray-800">{user.name}</span>
            <span className="font-mono text-[11px] text-gray-500">{user.loginId}</span>
          </div>
        ) : (
          <span className="text-gray-500">Chưa đăng nhập</span>
        )}
      </Section>

      <Section title="Tài khoản dùng thử (seed)">
        <ul className="m-0 list-none space-y-2 p-0">
          {SEED_ACCOUNTS.map((account) => {
            const active = user?.loginId === account.loginId;
            return (
              <li
                key={account.loginId}
                className="flex items-center gap-2 rounded-md border border-solid border-gray-200 p-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-gray-800">{account.label}</div>
                  <div className="font-mono text-[11px] text-gray-500">
                    CH: {account.tenantRef} / TK: {account.loginId} / MK: {SEED_PASSWORD}
                  </div>
                </div>
                <Button
                  variant={active ? "default" : "primary"}
                  disabled={!!pending || active}
                  onClick={() => loginAs(account)}
                >
                  <LogIn size={12} />
                  {active ? "Đang dùng" : pending === account.loginId ? "Đang vào…" : "Đăng nhập"}
                </Button>
              </li>
            );
          })}
        </ul>
        {error && <p className="m-0 mt-2 text-red-600">{error}</p>}
      </Section>
    </div>
  );
}
