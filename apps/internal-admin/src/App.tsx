import React, { useEffect, useState } from "react";
import Login from "./pages/Login";
import {
  ADMIN_AUTH_EXPIRED_EVENT,
  AdminProfile,
  getAdminProfile,
  getAdminToken,
} from "./utils/adminAuth";
import Layout from "./components/Layout";
import Dashboard from "./pages/Dashboard";
import Tenants from "./pages/Tenants";
import Subscriptions from "./pages/Subscriptions";
import Settings from "./pages/Settings";
import Logs from "./pages/Logs";

const App: React.FC = () => {
  const [activePage, setActivePage] = useState<string>("dashboard");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [admin, setAdmin] = useState<AdminProfile | null>(() =>
    getAdminToken() ? getAdminProfile() : null,
  );

  // Token hết hạn (API trả 401) → quay về màn đăng nhập
  useEffect(() => {
    const onExpired = () => setAdmin(null);
    window.addEventListener(ADMIN_AUTH_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(ADMIN_AUTH_EXPIRED_EVENT, onExpired);
  }, []);

  // Simple state router to render correct view inside global dashboard layout
  const renderPage = () => {
    switch (activePage) {
      case "dashboard":
        return <Dashboard />;
      case "tenants":
        return <Tenants />;
      case "subscriptions":
        return <Subscriptions />;
      case "settings":
        return <Settings />;
      case "logs":
        return <Logs />;
      default:
        return <Dashboard />;
    }
  };

  if (!admin) {
    return <Login onLoggedIn={setAdmin} />;
  }

  return (
    <Layout
      activePage={activePage}
      setActivePage={setActivePage}
      searchTerm={searchTerm}
      setSearchTerm={setSearchTerm}
    >
      {renderPage()}
    </Layout>
  );
};

export default App;
