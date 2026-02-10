import { useState } from "react";
import { postJson } from "../api";

const PROGRESS_STEPS = [
  "Fetching ticket details...",
  "Searching knowledge base...",
  "Searching past resolutions...",
  "Finding similar tickets...",
  "Generating fix steps & draft...",
];

export default function ResolveAssistPage({ ticketId, onBack }) {
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [progressIdx, setProgressIdx] = useState(0);
  const [err, setErr] = useState("");
  const [draftText, setDraftText] = useState("");
  const [outcomeLoading, setOutcomeLoading] = useState(null);
  const [outcomeDone, setOutcomeDone] = useState(false);
  const [showNotesFor, setShowNotesFor] = useState(null);
  const [notes, setNotes] = useState("");
  const [collapsed, setCollapsed] = useState({ kb: true, resolutions: true, similar: true });

  if (!ticketId) {
    return (
      <div style={shell}>
        <div style={{ textAlign: "center", padding: 60, color: "#8a8a8f" }}>
          No ticket selected. Go back to My Tickets.
          <br />
          <button onClick={onBack} style={{ ...backBtn, marginTop: 16 }}>Back to My Tickets</button>
        </div>
      </div>
    );
  }

  async function handleRunResolve() {
    setLoading(true);
    setErr("");
    setProgressIdx(0);
    setResult(null);

    const interval = setInterval(() => {
      setProgressIdx((prev) => Math.min(prev + 1, PROGRESS_STEPS.length - 1));
    }, 1800);

    try {
      const res = await postJson(`/api/tickets/${ticketId}/resolve-assist`, {});
      setResult(res);
      setDraftText(res.draft_followup || "");
    } catch (e) {
      setErr(e.message || "Resolve Assist failed");
    } finally {
      clearInterval(interval);
      setLoading(false);
    }
  }

  async function handleOutcome(outcome) {
    if (outcome === "solved" && showNotesFor !== "solved") {
      setShowNotesFor("solved");
      return;
    }
    setOutcomeLoading(outcome);
    try {
      await postJson(`/api/tickets/${ticketId}/outcome`, { outcome, notes: notes || null });
      setOutcomeDone(true);
    } catch (e) {
      setErr(e.message || "Failed to mark outcome");
    } finally {
      setOutcomeLoading(null);
    }
  }

  const ticket = result?.ticket;

  return (
    <div style={shell}>
      <div style={{ animation: "fadeIn 0.4s ease" }}>
        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 24 }}>
          <button onClick={onBack} style={backBtn}>{"\u2190"} Back</button>
          <span style={ticketBadge}>{ticketId}</span>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, color: "#f0f0f0" }}>
            Resolve Assist
          </h1>
        </div>

        {/* Ticket Summary (if loaded) */}
        {ticket && (
          <div style={summaryCard}>
            <div style={{ fontSize: 12, color: "#8a8a8f", marginBottom: 8 }}>Ticket Summary</div>
            <div style={{ fontSize: 15, fontWeight: 600, color: "#f0f0f0", marginBottom: 6 }}>
              {ticket.subject || ticket.text?.split("\n")[0]?.replace("Subject:", "").trim() || "No subject"}
            </div>
            <div style={{ fontSize: 13, color: "#b0b0b5", lineHeight: 1.6, marginBottom: 12, whiteSpace: "pre-wrap" }}>
              {ticket.description || ticket.text || ""}
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              {ticket.category && <InfoPill label="Category" value={ticket.category} />}
              {ticket.priority && <InfoPill label="Priority" value={ticket.priority} />}
              {ticket.assigned_team && <InfoPill label="Team" value={ticket.assigned_team} />}
            </div>
          </div>
        )}

        {/* Run Button */}
        {!result && !loading && (
          <button onClick={handleRunResolve} style={runBtn}>
            {"\u26A1"} Run Resolve Assist
          </button>
        )}

        {/* Loading Progress */}
        {loading && (
          <div style={progressBox}>
            {PROGRESS_STEPS.map((step, i) => (
              <div key={i} style={{
                display: "flex", alignItems: "center", gap: 10, marginBottom: 10,
                opacity: i <= progressIdx ? 1 : 0.3,
                transition: "opacity 0.3s ease",
              }}>
                <span style={{
                  width: 20, height: 20, borderRadius: "50%", display: "flex",
                  alignItems: "center", justifyContent: "center", fontSize: 12,
                  background: i < progressIdx ? "rgba(34,197,94,0.15)" : i === progressIdx ? "rgba(10,196,224,0.15)" : "#1a1a1d",
                  color: i < progressIdx ? "#22c55e" : i === progressIdx ? "#0AC4E0" : "#8a8a8f",
                  border: i === progressIdx ? "1px solid rgba(10,196,224,0.3)" : "1px solid #2a2a2e",
                }}>
                  {i < progressIdx ? "\u2713" : i === progressIdx ? (
                    <span style={{ display: "inline-block", width: 10, height: 10, border: "2px solid #0AC4E0", borderTopColor: "transparent", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
                  ) : (i + 1)}
                </span>
                <span style={{ fontSize: 13, color: i <= progressIdx ? "#f0f0f0" : "#8a8a8f" }}>
                  {step}
                </span>
              </div>
            ))}
          </div>
        )}

        {err && <div style={errorBox}>{err}</div>}

        {/* Results */}
        {result && !outcomeDone && (
          <div style={{ display: "flex", flexDirection: "column", gap: 20, marginTop: 20 }}>
            {/* Fix Steps */}
            {result.fix_steps && result.fix_steps.length > 0 && (
              <div style={sectionCard}>
                <h3 style={sectionTitle}>Step-by-Step Fix</h3>
                <ol style={{ margin: 0, paddingLeft: 20, color: "#e0e0e5", fontSize: 14, lineHeight: 1.8 }}>
                  {result.fix_steps.map((step, i) => (
                    <li key={i} style={{ marginBottom: 6 }}>{step}</li>
                  ))}
                </ol>
              </div>
            )}

            {/* KB Matches */}
            {result.kb_hits && result.kb_hits.length > 0 && (
              <div style={sectionCard}>
                <button onClick={() => setCollapsed(p => ({ ...p, kb: !p.kb }))} style={collapseBtn}>
                  <h3 style={sectionTitle}>KB Matches ({result.kb_hits.length})</h3>
                  <span style={{ color: "#8a8a8f", fontSize: 12 }}>{collapsed.kb ? "\u25B6" : "\u25BC"}</span>
                </button>
                {!collapsed.kb && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 12 }}>
                    {result.kb_hits.map((h, i) => (
                      <div key={i} style={hitCard}>
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                          <span style={{ fontWeight: 600, color: "#f0f0f0", fontSize: 13 }}>{h.title || h.doc_id || `KB #${i + 1}`}</span>
                          {h._score != null && <span style={scoreBadge}>{h._score.toFixed(1)}</span>}
                        </div>
                        <div style={{ fontSize: 13, color: "#b0b0b5", lineHeight: 1.5 }}>
                          {(h.content || "").substring(0, 300)}{(h.content || "").length > 300 ? "..." : ""}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Past Resolutions */}
            {result.resolution_hits && result.resolution_hits.length > 0 && (
              <div style={sectionCard}>
                <button onClick={() => setCollapsed(p => ({ ...p, resolutions: !p.resolutions }))} style={collapseBtn}>
                  <h3 style={sectionTitle}>Past Resolutions ({result.resolution_hits.length})</h3>
                  <span style={{ color: "#8a8a8f", fontSize: 12 }}>{collapsed.resolutions ? "\u25B6" : "\u25BC"}</span>
                </button>
                {!collapsed.resolutions && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 12 }}>
                    {result.resolution_hits.map((h, i) => (
                      <div key={i} style={hitCard}>
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                          <span style={{ fontWeight: 600, color: "#f0f0f0", fontSize: 13 }}>{h.resolution_id || `Res #${i + 1}`}</span>
                          {h._score != null && <span style={scoreBadge}>{h._score.toFixed(1)}</span>}
                        </div>
                        {h.root_cause && <div style={{ fontSize: 12, color: "#f59e0b", marginBottom: 4 }}>Root cause: {h.root_cause}</div>}
                        {h.fix && <div style={{ fontSize: 13, color: "#b0b0b5", lineHeight: 1.5 }}>Fix: {h.fix}</div>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Similar Tickets */}
            {result.similar_tickets && result.similar_tickets.length > 0 && (
              <div style={sectionCard}>
                <button onClick={() => setCollapsed(p => ({ ...p, similar: !p.similar }))} style={collapseBtn}>
                  <h3 style={sectionTitle}>Similar Tickets ({result.similar_tickets.length})</h3>
                  <span style={{ color: "#8a8a8f", fontSize: 12 }}>{collapsed.similar ? "\u25B6" : "\u25BC"}</span>
                </button>
                {!collapsed.similar && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>
                    {result.similar_tickets.map((h, i) => (
                      <div key={i} style={{ ...hitCard, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <div>
                          <span style={{ fontWeight: 600, color: "#f0f0f0", fontSize: 13, marginRight: 10 }}>{h.ticket_id || h._id}</span>
                          <span style={{ color: "#b0b0b5", fontSize: 13 }}>
                            {h.subject || h.text?.split("\n")[0]?.replace("Subject:", "").trim() || ""}
                          </span>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          {h.status && <StatusPill status={h.status} />}
                          {h._score != null && <span style={scoreBadge}>{h._score.toFixed(1)}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Clarification Questions */}
            {result.clarification_questions && result.clarification_questions.length > 0 && (
              <div style={sectionCard}>
                <h3 style={sectionTitle}>Clarification Questions</h3>
                <ul style={{ margin: 0, paddingLeft: 20, color: "#f59e0b", fontSize: 14, lineHeight: 1.8 }}>
                  {result.clarification_questions.map((q, i) => (
                    <li key={i}>{q}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Draft Follow-up */}
            <div style={sectionCard}>
              <h3 style={sectionTitle}>Draft Follow-up</h3>
              <textarea
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                style={draftTextarea}
                rows={6}
              />
            </div>

            {/* Mark Outcome */}
            <div style={sectionCard}>
              <h3 style={sectionTitle}>Mark Outcome</h3>
              <div style={{ display: "flex", gap: 12, marginTop: 8, flexWrap: "wrap" }}>
                <button
                  onClick={() => handleOutcome("solved")}
                  disabled={!!outcomeLoading}
                  style={outcomeBtn("#22c55e", !!outcomeLoading)}
                >
                  {outcomeLoading === "solved" ? "Saving..." : "\u2713 Solved"}
                </button>
                <button
                  onClick={() => handleOutcome("escalated")}
                  disabled={!!outcomeLoading}
                  style={outcomeBtn("#f59e0b", !!outcomeLoading)}
                >
                  {outcomeLoading === "escalated" ? "Saving..." : "\u26A0 Escalate"}
                </button>
                <button
                  onClick={() => handleOutcome("no_answer")}
                  disabled={!!outcomeLoading}
                  style={outcomeBtn("#ef4444", !!outcomeLoading)}
                >
                  {outcomeLoading === "no_answer" ? "Saving..." : "\u2717 No Answer"}
                </button>
              </div>
              {showNotesFor === "solved" && (
                <div style={{ marginTop: 14 }}>
                  <div style={{ fontSize: 12, color: "#8a8a8f", marginBottom: 6 }}>Resolution Notes</div>
                  <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Describe how the issue was resolved..."
                    style={{ ...draftTextarea, minHeight: 80 }}
                    rows={3}
                  />
                  <button
                    onClick={() => handleOutcome("solved")}
                    disabled={!!outcomeLoading}
                    style={{ ...outcomeBtn("#22c55e", !!outcomeLoading), marginTop: 10 }}
                  >
                    {outcomeLoading === "solved" ? "Saving..." : "Confirm Solved"}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Success Banner */}
        {outcomeDone && (
          <div style={successBanner}>
            <span style={{ fontSize: 24 }}>{"\u2705"}</span>
            <div>
              <div style={{ fontWeight: 600, color: "#22c55e", fontSize: 16 }}>Outcome saved successfully!</div>
              <div style={{ color: "#8a8a8f", fontSize: 13, marginTop: 4 }}>The ticket has been updated.</div>
            </div>
            <button onClick={onBack} style={{ ...backBtn, marginLeft: "auto" }}>
              Back to My Tickets
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function InfoPill({ label, value }) {
  return (
    <span style={{
      padding: "3px 10px", borderRadius: 6, fontSize: 12, fontWeight: 600,
      background: "rgba(138,138,143,0.12)", border: "1px solid rgba(138,138,143,0.2)",
      color: "#b0b0b5",
    }}>
      {label}: {value}
    </span>
  );
}

function StatusPill({ status }) {
  const colors = {
    triaged: "#22c55e", in_progress: "#3b82f6", solved: "#22c55e",
    escalated: "#ef4444", no_answer: "#8a8a8f", needs_review: "#f59e0b",
  };
  const c = colors[status] || "#8a8a8f";
  return (
    <span style={{
      padding: "2px 8px", borderRadius: 6, fontSize: 11, fontWeight: 600,
      background: `${c}1f`, border: `1px solid ${c}40`, color: c,
    }}>
      {status}
    </span>
  );
}

/* ── Styles ── */
const shell = {
  maxWidth: 1060, margin: "0 auto", padding: "40px 24px",
  fontFamily: "'Inter', system-ui, sans-serif",
};

const backBtn = {
  padding: "6px 14px", borderRadius: 8, border: "1px solid #2a2a2e",
  background: "#141416", color: "#b0b0b5", fontSize: 13, fontWeight: 500,
  cursor: "pointer", fontFamily: "inherit", transition: "all 0.15s ease",
};

const ticketBadge = {
  padding: "4px 12px", borderRadius: 8, fontSize: 13, fontWeight: 700,
  background: "rgba(10,196,224,0.12)", border: "1px solid rgba(10,196,224,0.3)",
  color: "#0AC4E0", letterSpacing: "0.02em",
};

const summaryCard = {
  background: "#141416", border: "1px solid #2a2a2e", borderRadius: 16,
  padding: "20px 24px", marginBottom: 20,
};

const runBtn = {
  padding: "12px 28px", borderRadius: 12,
  border: "1px solid rgba(10,196,224,0.3)",
  background: "linear-gradient(135deg, rgba(10,196,224,0.12), rgba(9,146,194,0.12))",
  color: "#0AC4E0", fontSize: 15, fontWeight: 600, cursor: "pointer",
  fontFamily: "'Inter', system-ui, sans-serif", transition: "all 0.2s ease",
};

const progressBox = {
  background: "#141416", border: "1px solid #2a2a2e", borderRadius: 16,
  padding: "24px", marginTop: 20,
};

const sectionCard = {
  background: "#141416", border: "1px solid #2a2a2e", borderRadius: 16,
  padding: "20px 24px",
};

const sectionTitle = {
  margin: 0, fontSize: 16, fontWeight: 600, color: "#f0f0f0",
};

const collapseBtn = {
  display: "flex", alignItems: "center", justifyContent: "space-between",
  width: "100%", background: "none", border: "none", padding: 0,
  cursor: "pointer", fontFamily: "inherit",
};

const hitCard = {
  padding: "12px 16px", borderRadius: 10, background: "#0a0a0b",
  border: "1px solid #2a2a2e",
};

const scoreBadge = {
  padding: "2px 8px", borderRadius: 6, fontSize: 11, fontWeight: 600,
  background: "rgba(9,146,194,0.12)", color: "#0992C2", whiteSpace: "nowrap",
};

const draftTextarea = {
  width: "100%", padding: "12px 16px", borderRadius: 10,
  border: "1px solid #2a2a2e", background: "#0a0a0b", color: "#e0e0e5",
  fontSize: 13, lineHeight: 1.6, fontFamily: "inherit", resize: "vertical",
  outline: "none", marginTop: 10, boxSizing: "border-box",
};

function outcomeBtn(color, disabled) {
  return {
    padding: "10px 22px", borderRadius: 10,
    border: `1px solid ${color}4d`,
    background: disabled ? `${color}0f` : `${color}1f`,
    color: disabled ? "#8a8a8f" : color,
    cursor: disabled ? "not-allowed" : "pointer",
    fontSize: 14, fontWeight: 600, transition: "all 0.15s ease",
    fontFamily: "'Inter', system-ui, sans-serif",
  };
}

const successBanner = {
  display: "flex", alignItems: "center", gap: 16, padding: "24px 28px",
  borderRadius: 16, background: "rgba(34,197,94,0.06)",
  border: "1px solid rgba(34,197,94,0.2)", marginTop: 24,
};

const errorBox = {
  marginTop: 16, padding: "12px 16px", borderRadius: 12,
  background: "rgba(239, 68, 68, 0.08)", border: "1px solid rgba(239, 68, 68, 0.2)",
  color: "#ef4444", fontSize: 14,
};
