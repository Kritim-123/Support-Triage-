import { useEffect, useState } from "react";
import BulkImportPage from "./pages/BulkImportPage";
import DashboardPage from "./pages/DashboardPage";
import ReviewPage from "./pages/ReviewPage";
import RunTriagePage from "./pages/RunTriagePage";
import SetupPage from "./pages/SetupPage";
import MyTicketsPage from "./pages/MyTicketsPage";
import ResolveAssistPage from "./pages/ResolveAssistPage";
import { getJson, postJson, getToken, clearToken } from "./api";

function getNavItems(role) {
  if (role === "admin") {
    return [
      { key: "dashboard", label: "Dashboard", icon: "\u25C8" },
      { key: "import", label: "Import Data", icon: "\u21E9" },
      { key: "triage", label: "Run Triage", icon: "\u26A1" },
      { key: "review", label: "Review & Assign", icon: "\u2611" },
    ];
  }
  return [
    { key: "dashboard", label: "Dashboard", icon: "\u25C8" },
    { key: "my-tickets", label: "My Tickets", icon: "\u2637" },
  ];
}

export default function App() {
  const [page, setPage] = useState("dashboard");
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [selectedTicketId, setSelectedTicketId] = useState(null);

  useEffect(() => {
    if (!getToken()) {
      setChecking(false);
      return;
    }
    getJson("/api/auth/me")
      .then((res) => setUser(res.user))
      .catch(() => clearToken())
      .finally(() => setChecking(false));
  }, []);

  async function handleLogout() {
    try {
      await postJson("/api/auth/logout", {});
    } catch {
      // ignore
    }
    clearToken();
    setUser(null);
  }

  function handleOpenResolve(ticketId) {
    setSelectedTicketId(ticketId);
    setPage("resolve-assist");
  }

  function handleBackToTickets() {
    setSelectedTicketId(null);
    setPage("my-tickets");
  }

  if (checking) {
    return (
      <div style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        alignItems: "center",
        height: "100vh",
        background: "#0a0a0b",
        color: "#f0f0f0",
        gap: 16,
      }}>
        <div style={{
          width: 40,
          height: 40,
          border: "3px solid #2a2a2e",
          borderTopColor: "#0992C2",
          borderRadius: "50%",
          animation: "spin 0.8s linear infinite",
        }} />
        <span style={{ color: "#8a8a8f", fontSize: 14 }}>Loading...</span>
      </div>
    );
  }

  if (!user) {
    return <SetupPage onLogin={(u) => setUser(u)} />;
  }

  const role = user.role || "employee";

  const adminPages = {
    dashboard: <DashboardPage onNavigate={setPage} role={role} />,
    import: <BulkImportPage />,
    triage: <RunTriagePage />,
    review: <ReviewPage />,
  };

  const employeePages = {
    dashboard: <DashboardPage onNavigate={setPage} role={role} />,
    "my-tickets": <MyTicketsPage onOpenResolve={handleOpenResolve} />,
    "resolve-assist": (
      <ResolveAssistPage
        ticketId={selectedTicketId}
        onBack={handleBackToTickets}
      />
    ),
  };

  const pages = role === "admin" ? adminPages : employeePages;
  const navItems = getNavItems(role);

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "#0a0a0b" }}>
      <Sidebar page={page} setPage={setPage} user={user} onLogout={handleLogout} navItems={navItems} />
      <main style={{
        flex: 1,
        marginLeft: 240,
        minHeight: "100vh",
        animation: "fadeIn 0.3s ease",
      }}>
        {pages[page] || pages.dashboard}
      </main>
    </div>
  );
}

function Sidebar({ page, setPage, user, onLogout, navItems }) {
  return (
    <aside style={{
      position: "fixed",
      top: 0,
      left: 0,
      bottom: 0,
      width: 240,
      background: "rgba(20, 20, 22, 0.9)",
      backdropFilter: "blur(20px)",
      WebkitBackdropFilter: "blur(20px)",
      borderRight: "1px solid #2a2a2e",
      display: "flex",
      flexDirection: "column",
      zIndex: 50,
      fontFamily: "'Inter', system-ui, sans-serif",
    }}>
      {/* Brand */}
      <div style={{
        padding: "24px 20px 20px",
        borderBottom: "1px solid #2a2a2e",
      }}>
        <div style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
        }}>
          <div style={{
            width: 32,
            height: 32,
            borderRadius: 8,
            background: "linear-gradient(135deg, #0992C2, #0AC4E0)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 16,
            fontWeight: 700,
            color: "#fff",
          }}>
            T
          </div>
          <div>
            <div style={{ fontSize: 14, fontWeight: 600, color: "#f0f0f0" }}>
              Triage Agent
            </div>
            <div style={{ fontSize: 11, color: "#8a8a8f" }}>
              AI Support Engine
            </div>
          </div>
        </div>
      </div>

      {/* Nav Items */}
      <nav style={{ flex: 1, padding: "12px 8px" }}>
        {navItems.map((item) => {
          const active = page === item.key;
          return (
            <button
              key={item.key}
              onClick={() => setPage(item.key)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                width: "100%",
                padding: "10px 12px",
                marginBottom: 2,
                borderRadius: 10,
                border: "none",
                background: active
                  ? "rgba(9, 146, 194, 0.12)"
                  : "transparent",
                color: active ? "#F6E7BC" : "#8a8a8f",
                fontSize: 14,
                fontWeight: active ? 600 : 400,
                cursor: "pointer",
                transition: "all 0.15s ease",
                textAlign: "left",
                fontFamily: "inherit",
              }}
              onMouseEnter={(e) => {
                if (!active) e.currentTarget.style.background = "rgba(255,255,255,0.04)";
              }}
              onMouseLeave={(e) => {
                if (!active) e.currentTarget.style.background = "transparent";
              }}
            >
              <span style={{ fontSize: 16, width: 20, textAlign: "center" }}>
                {item.icon}
              </span>
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* User Info */}
      <div style={{
        padding: "16px 14px",
        borderTop: "1px solid #2a2a2e",
        display: "flex",
        alignItems: "center",
        gap: 10,
      }}>
        <div style={{
          width: 32,
          height: 32,
          borderRadius: "50%",
          background: "linear-gradient(135deg, #0AC4E0, #0992C2)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 13,
          fontWeight: 600,
          color: "#fff",
          flexShrink: 0,
        }}>
          {user.name?.charAt(0)?.toUpperCase() || "U"}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{
            fontSize: 13,
            fontWeight: 500,
            color: "#f0f0f0",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}>
            {user.name}
          </div>
          <span style={{
            display: "inline-block",
            fontSize: 10,
            fontWeight: 600,
            padding: "2px 8px",
            borderRadius: 6,
            background: (user.role || "employee") === "admin"
              ? "rgba(245, 158, 11, 0.15)"
              : "rgba(10, 196, 224, 0.15)",
            color: (user.role || "employee") === "admin"
              ? "#f59e0b"
              : "#0AC4E0",
            textTransform: "capitalize",
            letterSpacing: "0.02em",
            marginTop: 2,
            marginBottom: 2,
          }}>
            {(user.role || "employee") === "admin" ? "Admin" : "Employee"}
          </span>
          <button
            onClick={onLogout}
            style={{
              background: "none",
              border: "none",
              padding: 0,
              color: "#ef4444",
              fontSize: 12,
              cursor: "pointer",
              fontFamily: "inherit",
            }}
          >
            Sign out
          </button>
        </div>
      </div>
    </aside>
  );
}
