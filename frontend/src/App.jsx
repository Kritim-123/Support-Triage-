import { useEffect, useState } from "react";
import BulkImportPage from "./pages/BulkImportPage";
import RunTriagePage from "./pages/RunTriagePage";
import SetupPage from "./pages/SetupPage";
import { getJson, postJson, getToken, clearToken } from "./api";

export default function App() {
  const [page, setPage] = useState("import");
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);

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

  if (checking) {
    return (
      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: "100vh", fontFamily: "system-ui" }}>
        Loading...
      </div>
    );
  }

  if (!user) {
    return <SetupPage onLogin={(u) => setUser(u)} />;
  }

  return (
    <div>
      <TopNav page={page} setPage={setPage} user={user} onLogout={handleLogout} />
      {page === "import" ? <BulkImportPage /> : <RunTriagePage />}
    </div>
  );
}

function TopNav({ page, setPage, user, onLogout }) {
  return (
    <div style={nav()}>
      <div style={{ display: "flex", gap: 8 }}>
        <button
          onClick={() => setPage("import")}
          style={navBtn(page === "import")}
        >
          Bulk Import
        </button>
        <button
          onClick={() => setPage("triage")}
          style={navBtn(page === "triage")}
        >
          Run Triage
        </button>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <span style={{ color: "#666", fontSize: 14 }}>{user.name}</span>
        <button onClick={onLogout} style={logoutBtn}>
          Logout
        </button>
      </div>
    </div>
  );
}

function nav() {
  return {
    position: "sticky",
    top: 0,
    zIndex: 10,
    background: "white",
    borderBottom: "1px solid #eee",
    padding: "12px 16px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    fontFamily: "system-ui",
  };
}
function navBtn(active) {
  return {
    padding: "8px 12px",
    borderRadius: 999,
    border: "1px solid #ddd",
    background: active ? "#111" : "white",
    color: active ? "white" : "#111",
    cursor: "pointer",
  };
}

const logoutBtn = {
  padding: "6px 12px",
  borderRadius: 999,
  border: "1px solid #ddd",
  background: "white",
  color: "#c00",
  cursor: "pointer",
  fontSize: 13,
};
