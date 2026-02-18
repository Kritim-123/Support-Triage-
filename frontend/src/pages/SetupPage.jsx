import { useState } from "react";
import { postJson, setToken } from "../api";

export default function SetupPage({ onLogin }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [esUrl, setEsUrl] = useState("");
  const [esApiKey, setEsApiKey] = useState("");
  const [role, setRole] = useState("employee");
  const [mode, setMode] = useState("web"); // "web" or "slack"
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [slackBotToken, setSlackBotToken] = useState("");
  const [slackChannelId, setSlackChannelId] = useState("");
  const [slackUserId, setSlackUserId] = useState("");
  const [slackTeamId, setSlackTeamId] = useState("");

  const [abStatus, setAbStatus] = useState(null);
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
        role,
        mode,
        es_url: esUrl,
        es_api_key: esApiKey,
        slack_bot_token: mode === "slack" ? (slackBotToken.trim() || null) : null,
        slack_channel_id: mode === "slack" ? (slackChannelId.trim() || null) : null,
        slack_user_id: mode === "slack" ? (slackUserId.trim() || null) : null,
        slack_team_id: mode === "slack" ? (slackTeamId.trim() || null) : null,
      });
      setToken(res.token);

      if (res.agent_builder) {
        setAbStatus(res.agent_builder);
        if (!res.agent_builder.ok) {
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
      {/* Animated gradient background */}
      <div style={gradientBg} />

      {/* Left: Hero Visual */}
      <div style={heroSection}>
        <div style={{ position: "relative", zIndex: 1 }}>
          <h1 style={heroTitle}>
            <span style={gradientText}>Intelligent</span>
            <br />
            Support Triage
          </h1>
          <p style={heroDesc}>
            AI-powered ticket classification, priority routing, and automated
            responses — built on Elasticsearch and intelligent agents.
          </p>
          <div style={featureList}>
            {[
              "Auto-classify & prioritize tickets",
              "Knowledge base similarity search",
              "Intelligent response generation",
            ].map((f) => (
              <div key={f} style={featureItem}>
                <span style={checkIcon}>{"\u2713"}</span>
                <span>{f}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Floating SVG Network */}
        <svg
          width="320"
          height="280"
          viewBox="0 0 320 280"
          fill="none"
          style={{
            position: "absolute",
            right: -20,
            bottom: -20,
            opacity: 0.18,
            animation: "float 8s ease-in-out infinite",
          }}
        >
          <circle cx="60" cy="60" r="8" fill="#0992C2" />
          <circle cx="160" cy="30" r="6" fill="#0AC4E0" />
          <circle cx="260" cy="70" r="7" fill="#0992C2" />
          <circle cx="120" cy="140" r="10" fill="#0AC4E0" />
          <circle cx="220" cy="160" r="6" fill="#0992C2" />
          <circle cx="80" cy="200" r="5" fill="#0AC4E0" />
          <circle cx="200" cy="240" r="8" fill="#0992C2" />
          <circle cx="280" cy="200" r="5" fill="#0AC4E0" />
          <line x1="60" y1="60" x2="160" y2="30" stroke="#0992C2" strokeWidth="1.5" opacity="0.4" />
          <line x1="160" y1="30" x2="260" y2="70" stroke="#0AC4E0" strokeWidth="1.5" opacity="0.4" />
          <line x1="60" y1="60" x2="120" y2="140" stroke="#0AC4E0" strokeWidth="1.5" opacity="0.3" />
          <line x1="120" y1="140" x2="220" y2="160" stroke="#0992C2" strokeWidth="1.5" opacity="0.3" />
          <line x1="260" y1="70" x2="220" y2="160" stroke="#0AC4E0" strokeWidth="1.5" opacity="0.3" />
          <line x1="120" y1="140" x2="80" y2="200" stroke="#0992C2" strokeWidth="1.5" opacity="0.25" />
          <line x1="220" y1="160" x2="200" y2="240" stroke="#0AC4E0" strokeWidth="1.5" opacity="0.25" />
          <line x1="220" y1="160" x2="280" y2="200" stroke="#0992C2" strokeWidth="1.5" opacity="0.25" />
        </svg>
      </div>

      {/* Right: Login Card */}
      <div style={card}>
        <h2 style={{ margin: "0 0 4px", fontSize: 22, fontWeight: 700, color: "#f0f0f0" }}>
          Get Started
        </h2>
        <p style={{ margin: "0 0 28px", color: "#8a8a8f", fontSize: 14 }}>
          Choose your integration mode and connect to begin.
        </p>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* Mode selector */}
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontSize: 13, fontWeight: 500, color: "#8a8a8f" }}>Integration Mode</span>
            <div style={roleToggleContainer}>
              {["web", "slack"].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  style={roleToggleBtn(mode === m)}
                >
                  {m === "web" ? "Web Interface" : "Slack Bot"}
                </button>
              ))}
            </div>
            <p style={{ margin: "4px 0 0", fontSize: 12, color: "#6a6a6f" }}>
              {mode === "web"
                ? "Use the web dashboard to manage and triage tickets."
                : "Connect a Slack bot to triage tickets via /triage command."}
            </p>
          </div>

          <div style={sectionDivider} />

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

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontSize: 13, fontWeight: 500, color: "#8a8a8f" }}>Role</span>
            <div style={roleToggleContainer}>
              {["employee", "admin"].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRole(r)}
                  style={roleToggleBtn(role === r)}
                >
                  {r === "employee" ? "Employee" : "Admin"}
                </button>
              ))}
            </div>
          </div>

          <div style={sectionDivider} />

          <label style={labelStyle}>
            {mode === "web" ? "Web URL" : "Elasticsearch URL"}
            <input
              style={inputStyle}
              value={esUrl}
              onChange={(e) => setEsUrl(e.target.value)}
              required
              placeholder="https://my-cluster.es.us-east-1.aws.elastic.cloud:443"
            />
          </label>

          <label style={labelStyle}>
            {mode === "web" ? "Elastic Agent Key" : "Elasticsearch API Key"}
            <input
              style={inputStyle}
              type="password"
              value={esApiKey}
              onChange={(e) => setEsApiKey(e.target.value)}
              required
              placeholder="Base64-encoded API key"
            />
          </label>

          {mode === "slack" && (
            <>
              <div style={sectionDivider} />

              <div>
                <div style={{ fontSize: 14, fontWeight: 600, color: "#f0f0f0", marginBottom: 6 }}>
                  Slack Configuration
                </div>
                <p style={{ margin: "0 0 12px", color: "#8a8a8f", fontSize: 13 }}>
                  Provide your Slack bot token and Slack identity mapping fields to enable user-scoped <strong>/triage</strong>.
                </p>
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <label style={labelStyle}>
                    Slack Bot Token
                    <input
                      style={inputStyle}
                      type="password"
                      value={slackBotToken}
                      onChange={(e) => setSlackBotToken(e.target.value)}
                      required
                      placeholder="xoxb-***"
                    />
                  </label>
                  <label style={labelStyle}>
                    Slack Channel ID
                    <input
                      style={inputStyle}
                      value={slackChannelId}
                      onChange={(e) => setSlackChannelId(e.target.value)}
                      required
                      placeholder="C012ABCDEF"
                    />
                  </label>
                  <label style={labelStyle}>
                    Slack User ID
                    <input
                      style={inputStyle}
                      value={slackUserId}
                      onChange={(e) => setSlackUserId(e.target.value)}
                      required
                      placeholder="U012ABCDEF"
                    />
                  </label>
                  <label style={labelStyle}>
                    Slack Team ID
                    <input
                      style={inputStyle}
                      value={slackTeamId}
                      onChange={(e) => setSlackTeamId(e.target.value)}
                      required
                      placeholder="T012ABCDEF"
                    />
                  </label>
                </div>
              </div>
            </>
          )}

          <details style={helpDetails}>
            <summary style={helpSummary}>Where do I get these?</summary>
            <ol style={helpList}>
              <li>
                Sign up at{" "}
                <a href="https://cloud.elastic.co" target="_blank" rel="noreferrer" style={linkStyle}>
                  cloud.elastic.co
                </a>{" "}
                and create a deployment.
              </li>
              <li>
                Copy the <strong>Elasticsearch endpoint</strong> from your deployment.
              </li>
              <li>
                In Kibana Dev Tools, run:<br />
                <code style={codeStyle}>POST /_security/api_key {`{"name":"my-key"}`}</code>
                <br />
                Copy the <code style={codeStyle}>encoded</code> value.
              </li>
            </ol>
          </details>

          {error && (
            <div style={errorBox}>
              {error}
            </div>
          )}

          {abStatus && (
            <div style={abStatus.ok ? abBannerOk : abBannerWarn}>
              <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>
                {abStatus.ok ? "Agent Builder: Connected" : "Agent Builder: Not Available"}
              </div>
              {abStatus.ok ? (
                <div style={{ fontSize: 12, color: "#22c55e" }}>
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
            <button type="submit" disabled={loading} style={btnStyle(loading)}>
              {loading && (
                <span style={{
                  display: "inline-block",
                  width: 16,
                  height: 16,
                  border: "2px solid rgba(255,255,255,0.3)",
                  borderTopColor: "#fff",
                  borderRadius: "50%",
                  animation: "spin 0.6s linear infinite",
                  marginRight: 8,
                  verticalAlign: "middle",
                }} />
              )}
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
  gap: 60,
  background: "#0a0a0b",
  fontFamily: "'Inter', system-ui, sans-serif",
  padding: "40px 32px",
  position: "relative",
  overflow: "hidden",
};

const gradientBg = {
  position: "absolute",
  inset: 0,
  background: "radial-gradient(ellipse at 20% 50%, rgba(9,146,194,0.08) 0%, transparent 60%), radial-gradient(ellipse at 80% 50%, rgba(10,196,224,0.06) 0%, transparent 60%)",
  backgroundSize: "200% 200%",
  animation: "gradientMove 12s ease infinite",
};

const heroSection = {
  position: "relative",
  maxWidth: 480,
  zIndex: 1,
};

const heroTitle = {
  fontSize: 42,
  fontWeight: 700,
  lineHeight: 1.15,
  margin: "0 0 20px",
  color: "#f0f0f0",
};

const gradientText = {
  background: "linear-gradient(135deg, #0992C2, #0AC4E0)",
  WebkitBackgroundClip: "text",
  WebkitTextFillColor: "transparent",
};

const heroDesc = {
  fontSize: 16,
  color: "#8a8a8f",
  lineHeight: 1.6,
  margin: "0 0 28px",
};

const featureList = {
  display: "flex",
  flexDirection: "column",
  gap: 12,
};

const featureItem = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  fontSize: 14,
  color: "#b0b0b5",
};

const checkIcon = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  width: 22,
  height: 22,
  borderRadius: "50%",
  background: "rgba(34, 197, 94, 0.15)",
  color: "#22c55e",
  fontSize: 12,
  fontWeight: 700,
  flexShrink: 0,
};

const card = {
  background: "rgba(20, 20, 22, 0.85)",
  backdropFilter: "blur(24px)",
  WebkitBackdropFilter: "blur(24px)",
  border: "1px solid #2a2a2e",
  borderRadius: 20,
  padding: "36px 40px",
  width: 420,
  position: "relative",
  zIndex: 1,
  animation: "slideUp 0.5s ease",
};

const labelStyle = {
  display: "flex",
  flexDirection: "column",
  gap: 6,
  fontSize: 13,
  fontWeight: 500,
  color: "#8a8a8f",
};

const inputStyle = {
  padding: "10px 14px",
  borderRadius: 10,
  border: "1px solid #2a2a2e",
  background: "#0a0a0b",
  color: "#f0f0f0",
  fontSize: 14,
  outline: "none",
  transition: "border-color 0.2s ease, box-shadow 0.2s ease",
  fontFamily: "'Inter', system-ui, sans-serif",
};

const sectionDivider = {
  height: 1,
  background: "#2a2a2e",
  margin: "8px 0 4px",
  borderRadius: 999,
};

const helpDetails = {
  fontSize: 13,
  color: "#8a8a8f",
  background: "rgba(42, 42, 46, 0.4)",
  borderRadius: 10,
  padding: "10px 14px",
  border: "1px solid #2a2a2e",
};

const helpSummary = {
  cursor: "pointer",
  fontWeight: 500,
  color: "#b0b0b5",
};

const helpList = {
  margin: "10px 0 0",
  paddingLeft: 18,
  lineHeight: 1.7,
  color: "#8a8a8f",
};

const linkStyle = {
  color: "#0992C2",
};

const codeStyle = {
  background: "rgba(9, 146, 194, 0.1)",
  padding: "2px 6px",
  borderRadius: 4,
  fontSize: 12,
  fontFamily: "'JetBrains Mono', monospace",
  color: "#F6E7BC",
};

function btnStyle(disabled) {
  return {
    marginTop: 4,
    padding: "12px 0",
    borderRadius: 12,
    border: "none",
    background: disabled
      ? "rgba(9, 146, 194, 0.4)"
      : "linear-gradient(135deg, #0992C2, #0AC4E0)",
    color: "white",
    fontSize: 14,
    fontWeight: 600,
    cursor: disabled ? "not-allowed" : "pointer",
    transition: "all 0.2s ease",
    fontFamily: "'Inter', system-ui, sans-serif",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  };
}

const errorBox = {
  color: "#ef4444",
  fontSize: 13,
  background: "rgba(239, 68, 68, 0.1)",
  border: "1px solid rgba(239, 68, 68, 0.2)",
  padding: "10px 14px",
  borderRadius: 10,
};

const abBannerOk = {
  background: "rgba(34, 197, 94, 0.1)",
  border: "1px solid rgba(34, 197, 94, 0.25)",
  borderRadius: 10,
  padding: "12px 16px",
  color: "#22c55e",
};

const abBannerWarn = {
  background: "rgba(245, 158, 11, 0.1)",
  border: "1px solid rgba(245, 158, 11, 0.25)",
  borderRadius: 10,
  padding: "12px 16px",
  color: "#f59e0b",
};

const roleToggleContainer = {
  display: "flex",
  borderRadius: 10,
  border: "1px solid #2a2a2e",
  background: "#0a0a0b",
  overflow: "hidden",
};

function roleToggleBtn(active) {
  return {
    flex: 1,
    padding: "9px 0",
    border: "none",
    background: active
      ? "linear-gradient(135deg, #0992C2, #0AC4E0)"
      : "transparent",
    color: active ? "#fff" : "#8a8a8f",
    fontSize: 13,
    fontWeight: active ? 600 : 400,
    cursor: "pointer",
    transition: "all 0.2s ease",
    fontFamily: "'Inter', system-ui, sans-serif",
  };
}

const abEnableBtn = {
  padding: "8px 16px",
  borderRadius: 8,
  border: "none",
  background: "linear-gradient(135deg, #0992C2, #0AC4E0)",
  color: "white",
  fontSize: 12,
  fontWeight: 600,
  cursor: "pointer",
  fontFamily: "'Inter', system-ui, sans-serif",
};

const abSkipBtn = {
  padding: "8px 16px",
  borderRadius: 8,
  border: "1px solid #2a2a2e",
  background: "transparent",
  color: "#8a8a8f",
  fontSize: 12,
  cursor: "pointer",
  fontFamily: "'Inter', system-ui, sans-serif",
};
