import { useState } from "react";
import { postJson, setToken } from "../api";

export default function SetupPage({ onLogin }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [esUrl, setEsUrl] = useState("");
  const [esApiKey, setEsApiKey] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Agent Builder status after setup
  const [abStatus, setAbStatus] = useState(null); // null | {ok, error?}
  const [enabling, setEnabling] = useState(false);
  const [pendingUser, setPendingUser] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setAbStatus(null);
    setLoading(true);
    try {
      const res = await postJson("/api/auth/setup", {
        name,
        email,
        es_url: esUrl,
        es_api_key: esApiKey,
      });
      setToken(res.token);

      // Check Agent Builder status before completing login
      if (res.agent_builder) {
        setAbStatus(res.agent_builder);
        if (!res.agent_builder.ok) {
          // Stay on page so user can enable it
          setPendingUser(res.user);
          setLoading(false);
          return;
        }
      }
      onLogin(res.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleEnable() {
    setEnabling(true);
    setError("");
    try {
      const res = await postJson("/api/agent-builder/enable", {});
      if (res.agent_builder?.ok) {
        setAbStatus({ ok: true });
        // Auto-continue login after short delay
        setTimeout(() => {
          if (pendingUser) onLogin(pendingUser);
        }, 1200);
      } else {
        setAbStatus(res.agent_builder || { ok: false, error: "Unknown error" });
      }
    } catch (err) {
      setAbStatus({ ok: false, error: err.message });
    } finally {
      setEnabling(false);
    }
  }

  function handleSkip() {
    if (pendingUser) onLogin(pendingUser);
  }

  return (
    <div style={wrapper}>
      <div style={card}>
        <h2 style={{ margin: "0 0 4px", fontFamily: "system-ui" }}>
          Support Triage Agent
        </h2>
        <p style={{ margin: "0 0 24px", color: "#666", fontSize: 14 }}>
          Connect your Elasticsearch cluster to get started.
        </p>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <label style={labelStyle}>
            Name
            <input
              style={inputStyle}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              placeholder="Jane Doe"
            />
          </label>

          <label style={labelStyle}>
            Email
            <input
              style={inputStyle}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              placeholder="jane@company.com"
            />
          </label>

          <label style={labelStyle}>
            Elasticsearch URL
            <input
              style={inputStyle}
              value={esUrl}
              onChange={(e) => setEsUrl(e.target.value)}
              required
              placeholder="https://my-cluster.es.us-east-1.aws.elastic.cloud:443"
            />
          </label>

          <label style={labelStyle}>
            Elasticsearch API Key
            <input
              style={inputStyle}
              type="password"
              value={esApiKey}
              onChange={(e) => setEsApiKey(e.target.value)}
              required
              placeholder="Base64-encoded API key"
            />
          </label>

          <details style={helpDetails}>
            <summary style={helpSummary}>Where do I get these?</summary>
            <ol style={helpList}>
              <li>
                Sign up for a free trial at{" "}
                <a href="https://cloud.elastic.co" target="_blank" rel="noreferrer" style={linkStyle}>
                  cloud.elastic.co
                </a>
                {" "}and create a deployment.
              </li>
              <li>
                Copy the <strong>Elasticsearch endpoint</strong> from your deployment
                page — that's the URL.
              </li>
              <li>
                Open <strong>Dev Tools</strong> in Kibana and run:<br />
                <code style={codeStyle}>POST /_security/api_key {`{"name":"my-key"}`}</code>
                <br />
                Copy the <code>encoded</code> value — that's your API key.
              </li>
            </ol>
          </details>

          {error && (
            <div style={{ color: "#c00", fontSize: 13, background: "#fff0f0", padding: "8px 12px", borderRadius: 6 }}>
              {error}
            </div>
          )}

          {/* Agent Builder status banner */}
          {abStatus && (
            <div style={abStatus.ok ? abBannerOk : abBannerWarn}>
              <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>
                {abStatus.ok ? "Agent Builder: Connected" : "Agent Builder: Not Available"}
              </div>
              {abStatus.ok ? (
                <div style={{ fontSize: 12, color: "#1a7a2e" }}>
                  Tools and agent provisioned successfully. Redirecting...
                </div>
              ) : (
                <>
                  <div style={{ fontSize: 12, marginBottom: 8 }}>
                    {abStatus.error || "Agent Builder could not be set up automatically."}
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      type="button"
                      onClick={handleEnable}
                      disabled={enabling}
                      style={abEnableBtn}
                    >
                      {enabling ? "Enabling..." : "Enable Agent Builder"}
                    </button>
                    <button
                      type="button"
                      onClick={handleSkip}
                      style={abSkipBtn}
                    >
                      Skip (use rule-based)
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {!abStatus && (
            <button type="submit" disabled={loading} style={btnStyle}>
              {loading ? "Connecting..." : "Connect & Start"}
            </button>
          )}
        </form>
      </div>
    </div>
  );
}

const wrapper = {
  minHeight: "100vh",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  background: "#f5f5f5",
  fontFamily: "system-ui",
};

const card = {
  background: "white",
  borderRadius: 12,
  padding: "32px 36px",
  width: 400,
  boxShadow: "0 2px 12px rgba(0,0,0,.08)",
};

const labelStyle = {
  display: "flex",
  flexDirection: "column",
  gap: 4,
  fontSize: 13,
  fontWeight: 500,
  color: "#333",
};

const inputStyle = {
  padding: "8px 10px",
  borderRadius: 6,
  border: "1px solid #ddd",
  fontSize: 14,
  outline: "none",
};

const helpDetails = {
  fontSize: 13,
  color: "#555",
  background: "#f9f9f9",
  borderRadius: 6,
  padding: "8px 12px",
};

const helpSummary = {
  cursor: "pointer",
  fontWeight: 500,
  color: "#333",
};

const helpList = {
  margin: "8px 0 0",
  paddingLeft: 18,
  lineHeight: 1.6,
};

const linkStyle = {
  color: "#0066cc",
};

const codeStyle = {
  background: "#eee",
  padding: "2px 5px",
  borderRadius: 3,
  fontSize: 12,
};

const btnStyle = {
  marginTop: 8,
  padding: "10px 0",
  borderRadius: 999,
  border: "none",
  background: "#111",
  color: "white",
  fontSize: 14,
  fontWeight: 600,
  cursor: "pointer",
};

const abBannerOk = {
  background: "#eafbe7",
  border: "1px solid #b5e2b0",
  borderRadius: 8,
  padding: "10px 14px",
  color: "#1a5c1f",
};

const abBannerWarn = {
  background: "#fff8e6",
  border: "1px solid #f0d58c",
  borderRadius: 8,
  padding: "10px 14px",
  color: "#7a5d00",
};

const abEnableBtn = {
  padding: "6px 14px",
  borderRadius: 6,
  border: "1px solid #111",
  background: "#111",
  color: "white",
  fontSize: 12,
  fontWeight: 600,
  cursor: "pointer",
};

const abSkipBtn = {
  padding: "6px 14px",
  borderRadius: 6,
  border: "1px solid #ccc",
  background: "white",
  color: "#555",
  fontSize: 12,
  cursor: "pointer",
};
