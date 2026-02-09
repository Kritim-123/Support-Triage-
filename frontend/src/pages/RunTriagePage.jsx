import { useEffect, useRef, useState } from "react";
import { postJson } from "../api";

const PROGRESS_STEPS = [
  { label: "Fetching ticket", icon: "\u{1F4E5}" },
  { label: "Searching KB", icon: "\u{1F50D}" },
  { label: "Finding similar cases", icon: "\u{1F517}" },
  { label: "Classifying", icon: "\u{1F3AF}" },
  { label: "Generating response", icon: "\u2728" },
];

export default function RunTriagePage() {
  const [mode, setMode] = useState("existing");
  const [ticketId, setTicketId] = useState("T-1001");
  const [force, setForce] = useState(false);
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [customer, setCustomer] = useState("");
  const [tags, setTags] = useState("");
  const [loading, setLoading] = useState(false);
  const [out, setOut] = useState(null);
  const [err, setErr] = useState("");
  const [progressStep, setProgressStep] = useState(0);
  const timerRef = useRef(null);

  useEffect(() => {
    if (loading) {
      setProgressStep(0);
      let step = 0;
      timerRef.current = setInterval(() => {
        step++;
        if (step < PROGRESS_STEPS.length) {
          setProgressStep(step);
        } else {
          clearInterval(timerRef.current);
        }
      }, 1800);
    } else {
      clearInterval(timerRef.current);
    }
    return () => clearInterval(timerRef.current);
  }, [loading]);

  async function runExisting() {
    setLoading(true);
    setErr("");
    setOut(null);
    try {
      const res = await postJson("/api/triage/run", {
        ticket_id: ticketId.trim(),
        force,
      });
      setOut(res);
    } catch (e) {
      setErr(e.message || "Failed");
    } finally {
      setLoading(false);
    }
  }

  async function createAndRun() {
    setLoading(true);
    setErr("");
    setOut(null);

    const cleanSubject = subject.trim();
    const cleanDescription = description.trim();
    if (!cleanSubject || !cleanDescription) {
      setLoading(false);
      setErr("Subject and description are required.");
      return;
    }

    const tagList = tags.split(",").map((t) => t.trim()).filter(Boolean);

    try {
      const created = await postJson("/api/tickets", {
        subject: cleanSubject,
        description: cleanDescription,
        customer: customer.trim() || null,
        tags: tagList,
      });

      const newId = created.ticket_id;
      if (!newId) throw new Error("Backend did not return ticket_id from /api/tickets");

      setTicketId(newId);

      const triaged = await postJson("/api/triage/run", {
        ticket_id: newId,
        force: true,
      });

      setOut({ created, triaged });
    } catch (e) {
      setErr(e.message || "Failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={shell}>
      <div style={{ animation: "fadeIn 0.4s ease" }}>
        <h1 style={pageTitle}>Run Triage</h1>
        <p style={pageDesc}>
          Triage an existing ticket or create a new one and run the AI agent.
        </p>

        {/* Tabs */}
        <div style={tabsRow}>
          <button
            onClick={() => setMode("existing")}
            style={tabPill(mode === "existing")}
            disabled={loading}
          >
            Existing Ticket
          </button>
          <button
            onClick={() => setMode("new")}
            style={tabPill(mode === "new")}
            disabled={loading}
          >
            New Ticket
          </button>
        </div>

        {/* Form */}
        {mode === "existing" ? (
          <div style={card}>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
              <input
                value={ticketId}
                onChange={(e) => setTicketId(e.target.value)}
                placeholder="T-1001"
                style={field}
                disabled={loading}
              />
              <label style={{ display: "flex", gap: 8, alignItems: "center", color: "#8a8a8f", fontSize: 14 }}>
                <input
                  type="checkbox"
                  checked={force}
                  onChange={(e) => setForce(e.target.checked)}
                  disabled={loading}
                  style={{ accentColor: "#0992C2" }}
                />
                Force re-triage
              </label>
              <button onClick={runExisting} disabled={loading} style={btnPrimary(loading)}>
                {loading ? "Running..." : "Run Agent"}
              </button>
            </div>
          </div>
        ) : (
          <div style={card}>
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Subject (required)"
                style={field}
                disabled={loading}
              />
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Description (required)"
                style={textArea}
                disabled={loading}
              />
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }}>
                <input
                  value={customer}
                  onChange={(e) => setCustomer(e.target.value)}
                  placeholder="Customer (optional)"
                  style={field}
                  disabled={loading}
                />
                <input
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                  placeholder="Tags (comma-separated)"
                  style={field}
                  disabled={loading}
                />
              </div>
              <button onClick={createAndRun} disabled={loading} style={btnPrimary(loading)}>
                {loading ? "Creating..." : "Create & Run Agent"}
              </button>
            </div>
          </div>
        )}

        {/* Progress Bar */}
        {loading && (
          <div style={{ ...card, marginTop: 16, animation: "slideUp 0.3s ease" }}>
            <div style={{ marginBottom: 16 }}>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{ width: `${((progressStep + 1) / PROGRESS_STEPS.length) * 100}%` }}
                />
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              {PROGRESS_STEPS.map((step, i) => {
                const done = i <= progressStep;
                const active = i === progressStep;
                return (
                  <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, flex: 1 }}>
                    <div style={{
                      width: 28,
                      height: 28,
                      borderRadius: "50%",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 13,
                      fontWeight: 600,
                      background: done
                        ? "linear-gradient(135deg, #0992C2, #0AC4E0)"
                        : "#2a2a2e",
                      color: done ? "#fff" : "#8a8a8f",
                      transition: "all 0.3s ease",
                      boxShadow: active ? "0 0 12px rgba(9,146,194,0.4)" : "none",
                    }}>
                      {done && i < progressStep ? "\u2713" : step.icon}
                    </div>
                    <span style={{
                      fontSize: 11,
                      color: done ? "#f0f0f0" : "#8a8a8f",
                      textAlign: "center",
                      fontWeight: active ? 600 : 400,
                      transition: "all 0.3s ease",
                    }}>
                      {step.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Error */}
        {err && (
          <div style={errorBox}>{err}</div>
        )}

        {/* Output */}
        {out && <TriageOutput data={out} />}
      </div>
    </div>
  );
}

/* ── Triage Output ── */
function TriageOutput({ data }) {
  const [showReasoning, setShowReasoning] = useState(false);

  const triage = data.triaged || data;
  const update = triage.update || {};
  const steps = triage.reasoning_steps || [];
  const agentMsg = triage.agent_message || "";

  if (triage.skipped) {
    return (
      <div style={{ ...card, marginTop: 16 }}>
        <h2 style={{ margin: "0 0 10px", color: "#f0f0f0" }}>Skipped</h2>
        <p style={{ color: "#8a8a8f" }}>{triage.reason}</p>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 16, animation: "slideUp 0.4s ease" }}>
      {/* Summary */}
      <div style={card}>
        <h2 style={{ margin: "0 0 16px", color: "#f0f0f0", fontSize: 18, fontWeight: 600 }}>Triage Result</h2>
        <div style={summaryGrid}>
          <SummaryItem label="Ticket" value={triage.ticket_id} />
          <SummaryItem label="Category" value={update.category} />
          <div>
            <div style={{ fontSize: 12, color: "#8a8a8f", marginBottom: 6 }}>Priority</div>
            <PriorityBadge priority={update.priority} />
          </div>
          <SummaryItem label="Assigned Team" value={update.assigned_team} />
          <div>
            <div style={{ fontSize: 12, color: "#8a8a8f", marginBottom: 6 }}>Confidence</div>
            <ConfidenceMeter value={update.confidence} />
          </div>
          <SummaryItem
            label="Review Required"
            value={update.review_required ? "Yes" : "No"}
            color={update.review_required ? "#ef4444" : "#22c55e"}
          />
          {update.duplicate_of && <SummaryItem label="Duplicate Of" value={update.duplicate_of} />}
          {update.bug_id && <SummaryItem label="Bug ID" value={update.bug_id} />}
          {update.bug_severity && <SummaryItem label="Bug Severity" value={update.bug_severity} />}
        </div>

        {update.missing_fields && update.missing_fields.length > 0 && (
          <div style={{ marginTop: 14, color: "#f59e0b", fontSize: 13, padding: "8px 12px", background: "rgba(245,158,11,0.08)", borderRadius: 8, border: "1px solid rgba(245,158,11,0.15)" }}>
            Missing fields: {update.missing_fields.join(", ")}
          </div>
        )}
      </div>

      {/* Suggested Reply */}
      {update.suggested_reply && (
        <div style={card}>
          <h3 style={{ margin: "0 0 12px", color: "#f0f0f0", fontSize: 16, fontWeight: 600 }}>Suggested Reply</h3>
          <div style={replyBubble}>{update.suggested_reply}</div>
        </div>
      )}

      {/* Agent Reasoning */}
      {(steps.length > 0 || agentMsg) && (
        <div style={card}>
          <button
            onClick={() => setShowReasoning(!showReasoning)}
            style={reasoningToggle}
          >
            <span style={{
              transform: showReasoning ? "rotate(90deg)" : "rotate(0)",
              transition: "transform 0.2s",
              display: "inline-block",
              fontSize: 12,
            }}>
              {"\u25B6"}
            </span>
            Agent Reasoning ({steps.length} step{steps.length !== 1 ? "s" : ""})
          </button>

          {showReasoning && (
            <div style={{ marginTop: 16, position: "relative", paddingLeft: 24 }}>
              {/* Vertical timeline line */}
              <div style={{
                position: "absolute",
                left: 7,
                top: 4,
                bottom: 4,
                width: 2,
                background: "linear-gradient(180deg, #0992C2, #0AC4E0)",
                borderRadius: 1,
                opacity: 0.3,
              }} />

              {steps.map((step, i) => (
                <div key={i} style={{
                  position: "relative",
                  marginBottom: 16,
                  animation: `slideUp 0.3s ease ${i * 0.05}s both`,
                }}>
                  {/* Timeline dot */}
                  <div style={{
                    position: "absolute",
                    left: -20,
                    top: 4,
                    width: 12,
                    height: 12,
                    borderRadius: "50%",
                    background: step.type === "tool_call" ? "#0992C2" : "#0AC4E0",
                    border: "2px solid #141416",
                  }} />

                  <div style={stepCard}>
                    <div style={{ fontWeight: 600, fontSize: 13, color: "#f0f0f0", marginBottom: 4 }}>
                      {step.type === "tool_call"
                        ? `\u{1F527} Tool: ${step.tool || step.name || "unknown"}`
                        : step.type || `Step ${i + 1}`}
                    </div>
                    {step.input && (
                      <div style={{ color: "#8a8a8f", fontSize: 12, fontFamily: "'JetBrains Mono', monospace" }}>
                        Input: {typeof step.input === "string" ? step.input : JSON.stringify(step.input)}
                      </div>
                    )}
                    {step.output && (
                      <div style={{ color: "#b0b0b5", fontSize: 12, marginTop: 4, fontFamily: "'JetBrains Mono', monospace" }}>
                        Output: {typeof step.output === "string" ? step.output.slice(0, 500) : JSON.stringify(step.output).slice(0, 500)}
                      </div>
                    )}
                    {step.message && (
                      <div style={{ color: "#b0b0b5", fontSize: 12, marginTop: 4 }}>{step.message}</div>
                    )}
                  </div>
                </div>
              ))}

              {agentMsg && (
                <div style={{ marginTop: 8 }}>
                  <div style={{ fontWeight: 600, marginBottom: 8, color: "#f0f0f0", fontSize: 13 }}>Full Agent Response</div>
                  <pre style={preBox}>{agentMsg}</pre>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Raw JSON */}
      <details style={{ marginTop: 4 }}>
        <summary style={{ cursor: "pointer", color: "#8a8a8f", fontSize: 13 }}>Raw JSON</summary>
        <pre style={preBox} className="mono">{JSON.stringify(data, null, 2)}</pre>
      </details>
    </div>
  );
}

function SummaryItem({ label, value, color }) {
  return (
    <div>
      <div style={{ fontSize: 12, color: "#8a8a8f", marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 15, fontWeight: 600, color: color || "#f0f0f0" }}>{value || "\u2014"}</div>
    </div>
  );
}

function PriorityBadge({ priority }) {
  const cls = priority === "P0" ? "badge badge-p0"
    : priority === "P1" ? "badge badge-p1"
    : priority === "P2" ? "badge badge-p2"
    : "badge badge-default";
  return <span className={cls}>{priority || "\u2014"}</span>;
}

function ConfidenceMeter({ value }) {
  if (value == null) return <span style={{ color: "#8a8a8f", fontSize: 15, fontWeight: 600 }}>{"\u2014"}</span>;
  const pct = Math.round(value * 100);
  const color = pct >= 80 ? "#22c55e" : pct >= 50 ? "#f59e0b" : "#ef4444";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <div style={{
        flex: 1,
        maxWidth: 100,
        height: 6,
        background: "#2a2a2e",
        borderRadius: 3,
        overflow: "hidden",
      }}>
        <div style={{
          width: `${pct}%`,
          height: "100%",
          borderRadius: 3,
          background: `linear-gradient(90deg, ${color}, ${color}aa)`,
          transition: "width 0.6s ease",
        }} />
      </div>
      <span style={{ fontSize: 14, fontWeight: 600, color }}>{pct}%</span>
    </div>
  );
}

/* ── Styles ── */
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
  margin: "0 0 20px",
  color: "#8a8a8f",
  fontSize: 15,
};

const tabsRow = {
  display: "flex",
  gap: 8,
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
};

const field = {
  flex: 1,
  minWidth: 0,
  padding: "10px 14px",
  borderRadius: 10,
  border: "1px solid #2a2a2e",
  background: "#0a0a0b",
  color: "#f0f0f0",
  fontSize: 14,
  outline: "none",
  fontFamily: "'Inter', system-ui, sans-serif",
  transition: "border-color 0.2s ease",
};

const textArea = {
  ...field,
  minHeight: 140,
  resize: "vertical",
  width: "100%",
};

function btnPrimary(disabled) {
  return {
    padding: "10px 20px",
    borderRadius: 10,
    border: "none",
    background: disabled
      ? "rgba(9, 146, 194, 0.3)"
      : "linear-gradient(135deg, #0992C2, #0AC4E0)",
    color: disabled ? "#8a8a8f" : "white",
    cursor: disabled ? "not-allowed" : "pointer",
    fontSize: 14,
    fontWeight: 600,
    transition: "all 0.2s ease",
    fontFamily: "'Inter', system-ui, sans-serif",
  };
}

const summaryGrid = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
  gap: 16,
};

const replyBubble = {
  padding: "16px 20px",
  borderRadius: 14,
  background: "rgba(9, 146, 194, 0.06)",
  border: "1px solid rgba(9, 146, 194, 0.15)",
  color: "#e0e0e5",
  fontSize: 14,
  lineHeight: 1.7,
  whiteSpace: "pre-wrap",
};

const reasoningToggle = {
  background: "none",
  border: "none",
  cursor: "pointer",
  fontSize: 15,
  fontWeight: 600,
  padding: 0,
  display: "flex",
  alignItems: "center",
  gap: 10,
  color: "#f0f0f0",
  fontFamily: "'Inter', system-ui, sans-serif",
};

const stepCard = {
  padding: "10px 14px",
  borderRadius: 10,
  background: "rgba(42, 42, 46, 0.4)",
  border: "1px solid #2a2a2e",
};

const preBox = {
  padding: 14,
  borderRadius: 12,
  background: "#0a0a0b",
  border: "1px solid #2a2a2e",
  overflow: "auto",
  color: "#b0b0b5",
  fontSize: 12,
  lineHeight: 1.5,
  whiteSpace: "pre-wrap",
  fontFamily: "'JetBrains Mono', monospace",
};

const errorBox = {
  marginTop: 14,
  padding: "12px 16px",
  borderRadius: 12,
  background: "rgba(239, 68, 68, 0.08)",
  border: "1px solid rgba(239, 68, 68, 0.2)",
  color: "#ef4444",
  fontSize: 14,
};
