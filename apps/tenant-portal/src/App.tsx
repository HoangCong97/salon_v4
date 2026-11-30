import React, { useEffect } from "react";
import AdaptiveRouter from "./routes/AdaptiveRouter";
import { ConfirmProvider } from "./components/desktop/ConfirmDialog";
import { AlertProvider } from "./components/desktop/AlertDialog";
import { ToastProvider } from "./components/desktop/ToastProvider";
import { useAuthStore } from "./store/useAuthStore";

function App() {
  // Danh sách chi nhánh lưu từ lúc đăng nhập có thể đã cũ (chi nhánh thêm/xóa sau đó) → tải lại khi mở trang
  useEffect(() => {
    useAuthStore.getState().refreshBranches();
  }, []);

  return (
    <ToastProvider>
      <AlertProvider>
        <ConfirmProvider>
          <AdaptiveRouter />
        </ConfirmProvider>
      </AlertProvider>
    </ToastProvider>
  );
}

export default App;
