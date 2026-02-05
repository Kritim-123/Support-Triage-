import { useState } from "react";
import BulkImportPage from "./pages/BulkImportPage";
import RunTriagePage from "./pages/RunTriagePage";

export default function App() {
  const [page, setPage] = useState("import");

  return (
    <div>
      <TopNav page={page} setPage={setPage} />
      {page === "import" ? <BulkImportPage /> : <RunTriagePage />}
    </div>
  );
}

function TopNav({ page, setPage }) {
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
      <span style={{ color: "#666" }}>React + FastAPI + Elasticsearch</span>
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
