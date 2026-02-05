import { useMemo, useState } from "react";
import JsonImportPanel from "../components/JsonImportPanel";

const CONFIG = {
  tickets: {
    label: "Tickets",
    endpoint: "/api/import/tickets",
    example: `[
  {
    "ticket_id": "T-1001",
    "subject": "Login fails with SSO",
    "description": "Users get redirected back to login after SAML auth. Started after update.",
    "customer": "Acme Corp",
    "tags": ["sso", "login"]
  }
]`,
  },
  kb_docs: {
    label: "KB Docs",
    endpoint: "/api/import/kb_docs",
    example: `[
  {
    "doc_id": "KB-001",
    "title": "Fix SAML redirect loop",
    "text": "If SSO redirects back to login, verify ACS URL, certificate, and IdP entity ID..."
  }
]`,
  },
  resolutions: {
    label: "Resolutions",
    endpoint: "/api/import/resolutions",
    example: `[
  {
    "resolution_id": "RES-014",
    "title": "Clear cached session + update SAML settings",
    "text": "Steps: 1) Clear cookies 2) Confirm ACS URL matches 3) Re-test SSO..."
  }
]`,
  },
};

export default function BulkImportPage() {
  const [tab, setTab] = useState("tickets");
  const cfg = useMemo(() => CONFIG[tab], [tab]);

  function setExample(key) {
    setText(example);
    setParsedCount(null);
    setError("");
    setResult(null);
    setTab(key);
  }

  return (
    <div style={shell()}>
      <header style={{ marginBottom: 16 }}>
        <h1 style={{ margin: "8px 0" }}>Support Triage Agent — Bulk Import</h1>
        <p style={{ marginTop: 0, color: "#444" }}>
          Add your own data. Import Tickets, KB Docs, and Resolutions into
          Elasticsearch.
        </p>
      </header>

      <nav style={tabs()}>
        {Object.entries(CONFIG).map(([key, val]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            style={tabBtn(key === tab)}
          >
            {val.label}
          </button>
        ))}
      </nav>

      <main style={card()}>
        <JsonImportPanel
          kind={tab}
          label={cfg.label}
          endpoint={cfg.endpoint}
          example={cfg.example}
        />
      </main>
    </div>
  );
}

function shell() {
  return {
    maxWidth: 980,
    margin: "32px auto",
    padding: "0 16px",
    fontFamily: "system-ui",
    boxSizing: "border-box",
  };
}

function card() {
  return {
    width: "100%",
    boxSizing: "border-box",
    border: "1px solid #eee",
    borderRadius: 16,
    background: "white",
    padding: 16,
    overflow: "hidden",
  };
}
function tabs() {
  return { display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 };
}
function tabBtn(active) {
  return {
    padding: "10px 12px",
    borderRadius: 999,
    border: "1px solid #ddd",
    background: active ? "#111" : "white",
    color: active ? "white" : "#111",
    cursor: "pointer",
  };
}
