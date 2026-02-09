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

  return (
    <div style={shell}>
      <div style={{ animation: "fadeIn 0.4s ease" }}>
        <header style={{ marginBottom: 20 }}>
          <h1 style={pageTitle}>Bulk Import</h1>
          <p style={pageDesc}>
            Import Tickets, KB Docs, and Resolutions into Elasticsearch.
          </p>
        </header>

        <nav style={tabsRow}>
          {Object.entries(CONFIG).map(([key, val]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              style={tabPill(key === tab)}
            >
              {val.label}
            </button>
          ))}
        </nav>

        <main style={card}>
          <JsonImportPanel
            key={tab}
            kind={tab}
            label={cfg.label}
            endpoint={cfg.endpoint}
            example={cfg.example}
          />
        </main>
      </div>
    </div>
  );
}

const shell = {
  maxWidth: 960,
  margin: "0 auto",
  padding: "40px 24px",
  fontFamily: "'Inter', system-ui, sans-serif",
};

const pageTitle = {
  margin: "0 0 4px",
  fontSize: 28,
  fontWeight: 700,
  color: "#f0f0f0",
};

const pageDesc = {
  margin: "0 0 0",
  color: "#8a8a8f",
  fontSize: 15,
};

const tabsRow = {
  display: "flex",
  gap: 8,
  flexWrap: "wrap",
  marginBottom: 16,
};

function tabPill(active) {
  return {
    padding: "10px 18px",
    borderRadius: 999,
    border: "1px solid " + (active ? "#0992C2" : "#2a2a2e"),
    background: active ? "rgba(9, 146, 194, 0.12)" : "transparent",
    color: active ? "#F6E7BC" : "#8a8a8f",
    cursor: "pointer",
    fontSize: 14,
    fontWeight: active ? 600 : 400,
    transition: "all 0.15s ease",
    fontFamily: "'Inter', system-ui, sans-serif",
  };
}

const card = {
  background: "#141416",
  border: "1px solid #2a2a2e",
  borderRadius: 16,
  padding: 20,
  overflow: "hidden",
};
