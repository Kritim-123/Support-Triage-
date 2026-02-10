import { useEffect, useState } from "react";
import { getJson, postJson } from "../api";

export default function ReviewPage() {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [actionLoading, setActionLoading] = useState({});
  const [expandedAll, setExpandedAll] = useState({});
  const [expandedReview, setExpandedReview] = useState({});
  const [assignInputs, setAssignInputs] = useState({});

  async function fetchTickets() {
    setLoading(true);
    setErr("");
    try {
      const res = await getJson("/api/tickets/triaged");
      setTickets(res.tickets || []);
    } catch (e) {
      setErr(e.message || "Failed to load tickets");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchTickets();
  }, []);

  async function handleReview(ticketId, action) {
    setActionLoading((prev) => ({ ...prev, [ticketId]: action }));
    try {
      const body = { action };
      if (action === "approve" && assignInputs[ticketId]) {
        body.assigned_to = assignInputs[ticketId];
      }
      await postJson(`/api/tickets/${ticketId}/review`, body);
      setTickets((prev) =>
        prev.map((t) =>
          t.ticket_id === ticketId
            ? {
                ...t,
                status: action === "approve" ? "triaged" : "rejected",
                review_required: action === "approve" ? false : t.review_required,
                assigned_to: action === "approve" ? assignInputs[ticketId] || t.assigned_to : t.assigned_to,
              }
            : t
        )
      );
    } catch (e) {
      setErr(e.message || "Review action failed");
    } finally {
      setActionLoading((prev) => ({ ...prev, [ticketId]: null }));
    }
  }

  async function handleEscalate(ticketId) {
    setActionLoading((prev) => ({ ...prev, [ticketId]: "escalate" }));
    try {
      await postJson(`/api/tickets/${ticketId}/escalate`, {});
      setTickets((prev) =>
        prev.map((t) =>
          t.ticket_id === ticketId
            ? { ...t, status: "escalated", priority: "P0", escalated: true }
            : t
        )
      );
    } catch (e) {
      setErr(e.message || "Escalation failed");
    } finally {
      setActionLoading((prev) => ({ ...prev, [ticketId]: null }));
    }
  }

  const needsReview = tickets.filter((t) => t.status === "needs_review");
  const allTriaged = tickets;

  return (
    <div style={shell}>
      <div style={{ animation: "fadeIn 0.4s ease" }}>
        <h1 style={pageTitle}>Triage Review</h1>
        <p style={pageDesc}>
          Review AI triage results. Approve or reject tickets that need human intervention.
        </p>

        {loading && (
          <div style={{ textAlign: "center", padding: 60 }}>
            <div style={spinner} />
            <div style={{ color: "#8a8a8f", marginTop: 12, fontSize: 14 }}>Loading tickets...</div>
          </div>
        )}

        {err && <div style={errorBox}>{err}</div>}

        {!loading && (
          <>
            {/* Needs Human Review */}
            <section style={{ marginBottom: 32 }}>
              <div style={sectionHeader}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={amberDot} />
                  <h2 style={sectionTitle}>Needs Human Review</h2>
                  <span style={countBadgeAmber}>{needsReview.length}</span>
                </div>
              </div>

              {needsReview.length === 0 ? (
                <div style={emptyState}>
                  No tickets need human review right now.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  {needsReview.map((t) => (
                    <ReviewCard
                      key={t.ticket_id}
                      ticket={t}
                      expanded={expandedReview[t.ticket_id]}
                      onToggle={() =>
                        setExpandedReview((p) => ({
                          ...p,
                          [t.ticket_id]: !p[t.ticket_id],
                        }))
                      }
                      onApprove={() => handleReview(t.ticket_id, "approve")}
                      onReject={() => handleReview(t.ticket_id, "reject")}
                      onEscalate={() => handleEscalate(t.ticket_id)}
                      actionLoading={actionLoading[t.ticket_id]}
                      assignTo={assignInputs[t.ticket_id] || ""}
                      onAssignChange={(val) =>
                        setAssignInputs((p) => ({ ...p, [t.ticket_id]: val }))
                      }
                    />
                  ))}
                </div>
              )}
            </section>

            {/* All Triage Results */}
            <section>
              <div style={sectionHeader}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={cyanDot} />
                  <h2 style={sectionTitle}>All Triage Results</h2>
                  <span style={countBadgeCyan}>{allTriaged.length}</span>
                </div>
              </div>

              {allTriaged.length === 0 ? (
                <div style={emptyState}>
                  No triaged tickets yet. Run triage first.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {allTriaged.map((t) => (
                    <TicketRow
                      key={t.ticket_id}
                      ticket={t}
                      expanded={expandedAll[t.ticket_id]}
                      onToggle={() =>
                        setExpandedAll((p) => ({
                          ...p,
                          [t.ticket_id]: !p[t.ticket_id],
                        }))
                      }
                    />
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}

/* ── Review Card (Needs Human Review section) ── */
function ReviewCard({ ticket, expanded, onToggle, onApprove, onReject, onEscalate, actionLoading, assignTo, onAssignChange }) {
  const t = ticket;
  return (
    <div style={reviewCardOuter}>
      {/* Header */}
      <div style={reviewCardHeader} onClick={onToggle}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flex: 1, minWidth: 0 }}>
          <span style={{ color: "#f59e0b", fontSize: 18 }}>{"\u26A0"}</span>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontWeight: 600, color: "#f0f0f0", fontSize: 14 }}>{t.ticket_id}</span>
              <PriorityBadge priority={t.priority} />
            </div>
            <div style={{ color: "#b0b0b5", fontSize: 13, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {t.subject || "No subject"}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <ConfidenceMeter value={t.confidence} />
          <span style={{ color: "#8a8a8f", fontSize: 12, transform: expanded ? "rotate(90deg)" : "rotate(0)", transition: "transform 0.2s" }}>
            {"\u25B6"}
          </span>
        </div>
      </div>

      {/* Expanded details */}
      {expanded && (
        <div style={reviewCardBody}>
          <div style={detailGrid}>
            <DetailItem label="Category" value={t.category} />
            <DetailItem label="Assigned Team" value={t.assigned_team} />
            <DetailItem label="Confidence" value={t.confidence != null ? `${Math.round(t.confidence * 100)}%` : "\u2014"} />
            {t.duplicate_of && <DetailItem label="Duplicate Of" value={t.duplicate_of} />}
            {t.bug_id && <DetailItem label="Bug ID" value={t.bug_id} />}
          </div>

          {t.missing_fields && t.missing_fields.length > 0 && (
            <div style={missingFieldsBox}>
              Missing fields: {t.missing_fields.join(", ")}
            </div>
          )}

          {t.suggested_reply && (
            <div style={{ marginTop: 12 }}>
              <div style={{ fontSize: 12, color: "#8a8a8f", marginBottom: 6 }}>Suggested Reply</div>
              <div style={replyBubble}>{t.suggested_reply}</div>
            </div>
          )}

          {/* Assign To */}
          <div style={{ marginTop: 14 }}>
            <div style={{ fontSize: 12, color: "#8a8a8f", marginBottom: 6 }}>Assign To (employee email)</div>
            <input
              type="text"
              placeholder="employee@company.com"
              value={assignTo}
              onChange={(e) => onAssignChange(e.target.value)}
              onClick={(e) => e.stopPropagation()}
              style={{
                width: "100%",
                padding: "8px 12px",
                borderRadius: 8,
                border: "1px solid #2a2a2e",
                background: "#0a0a0b",
                color: "#f0f0f0",
                fontSize: 13,
                fontFamily: "inherit",
                outline: "none",
                boxSizing: "border-box",
              }}
            />
          </div>

          {/* Action buttons */}
          <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
            <button
              onClick={(e) => { e.stopPropagation(); onApprove(); }}
              disabled={!!actionLoading}
              style={approveBtn(!!actionLoading)}
            >
              {actionLoading === "approve" ? "Approving..." : "\u2713 Approve"}
            </button>
            <button
              onClick={(e) => { e.stopPropagation(); onReject(); }}
              disabled={!!actionLoading}
              style={rejectBtn(!!actionLoading)}
            >
              {actionLoading === "reject" ? "Rejecting..." : "\u2717 Reject"}
            </button>
            {(t.priority === "P0" || t.priority === "P1") && t.status !== "escalated" && (
              <button
                onClick={(e) => { e.stopPropagation(); onEscalate(); }}
                disabled={!!actionLoading}
                style={escalateBtn(!!actionLoading)}
              >
                {actionLoading === "escalate" ? "Escalating..." : "\u26A0 Escalate"}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Ticket Row (All Triage Results section) ── */
function TicketRow({ ticket, expanded, onToggle }) {
  const t = ticket;
  return (
    <div style={rowOuter}>
      <div style={rowHeader} onClick={onToggle}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 0 }}>
          <span style={{ fontWeight: 600, color: "#f0f0f0", fontSize: 13, whiteSpace: "nowrap" }}>{t.ticket_id}</span>
          <span style={{ color: "#b0b0b5", fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {t.subject || "No subject"}
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexShrink: 0 }}>
          <span style={{ color: "#8a8a8f", fontSize: 12 }}>{t.category || "\u2014"}</span>
          <PriorityBadge priority={t.priority} />
          <ConfidenceSmall value={t.confidence} />
          <span style={{ color: "#8a8a8f", fontSize: 12 }}>{t.assigned_team || "\u2014"}</span>
          <StatusBadge status={t.status} />
          <span style={{ color: "#8a8a8f", fontSize: 12, transform: expanded ? "rotate(90deg)" : "rotate(0)", transition: "transform 0.2s" }}>
            {"\u25B6"}
          </span>
        </div>
      </div>

      {expanded && (
        <div style={rowBody}>
          <div style={detailGrid}>
            <DetailItem label="Category" value={t.category} />
            <DetailItem label="Priority" value={t.priority} />
            <DetailItem label="Assigned Team" value={t.assigned_team} />
            <DetailItem label="Confidence" value={t.confidence != null ? `${Math.round(t.confidence * 100)}%` : "\u2014"} />
            {t.duplicate_of && <DetailItem label="Duplicate Of" value={t.duplicate_of} />}
            {t.bug_id && <DetailItem label="Bug ID" value={t.bug_id} />}
          </div>

          {t.missing_fields && t.missing_fields.length > 0 && (
            <div style={missingFieldsBox}>
              Missing fields: {t.missing_fields.join(", ")}
            </div>
          )}

          {t.suggested_reply && (
            <div style={{ marginTop: 12 }}>
              <div style={{ fontSize: 12, color: "#8a8a8f", marginBottom: 6 }}>Suggested Reply</div>
              <div style={replyBubble}>{t.suggested_reply}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ── Shared Components ── */
function DetailItem({ label, value }) {
  return (
    <div>
      <div style={{ fontSize: 11, color: "#8a8a8f", marginBottom: 4 }}>{label}</div>
      <div style={{ fontSize: 14, fontWeight: 600, color: "#f0f0f0" }}>{value || "\u2014"}</div>
    </div>
  );
}

function PriorityBadge({ priority }) {
  const colors = {
    P0: { bg: "rgba(239,68,68,0.12)", border: "rgba(239,68,68,0.25)", color: "#ef4444" },
    P1: { bg: "rgba(245,158,11,0.12)", border: "rgba(245,158,11,0.25)", color: "#f59e0b" },
    P2: { bg: "rgba(59,130,246,0.12)", border: "rgba(59,130,246,0.25)", color: "#3b82f6" },
  };
  const c = colors[priority] || { bg: "rgba(138,138,143,0.12)", border: "rgba(138,138,143,0.25)", color: "#8a8a8f" };
  return (
    <span style={{
      padding: "2px 8px",
      borderRadius: 6,
      fontSize: 11,
      fontWeight: 600,
      background: c.bg,
      border: `1px solid ${c.border}`,
      color: c.color,
    }}>
      {priority || "\u2014"}
    </span>
  );
}

function StatusBadge({ status }) {
  const colors = {
    triaged: { bg: "rgba(34,197,94,0.12)", border: "rgba(34,197,94,0.25)", color: "#22c55e" },
    needs_review: { bg: "rgba(245,158,11,0.12)", border: "rgba(245,158,11,0.25)", color: "#f59e0b" },
    rejected: { bg: "rgba(239,68,68,0.12)", border: "rgba(239,68,68,0.25)", color: "#ef4444" },
    in_progress: { bg: "rgba(59,130,246,0.12)", border: "rgba(59,130,246,0.25)", color: "#3b82f6" },
    solved: { bg: "rgba(34,197,94,0.12)", border: "rgba(34,197,94,0.25)", color: "#22c55e" },
    escalated: { bg: "rgba(239,68,68,0.12)", border: "rgba(239,68,68,0.25)", color: "#ef4444" },
    no_answer: { bg: "rgba(138,138,143,0.12)", border: "rgba(138,138,143,0.25)", color: "#8a8a8f" },
  };
  const c = colors[status] || { bg: "rgba(138,138,143,0.12)", border: "rgba(138,138,143,0.25)", color: "#8a8a8f" };
  const labels = { needs_review: "Needs Review", in_progress: "In Progress", no_answer: "No Answer" };
  const label = labels[status] || status || "\u2014";
  return (
    <span style={{
      padding: "2px 8px",
      borderRadius: 6,
      fontSize: 11,
      fontWeight: 600,
      background: c.bg,
      border: `1px solid ${c.border}`,
      color: c.color,
      whiteSpace: "nowrap",
    }}>
      {label}
    </span>
  );
}

function ConfidenceMeter({ value }) {
  if (value == null) return <span style={{ color: "#8a8a8f", fontSize: 13 }}>{"\u2014"}</span>;
  const pct = Math.round(value * 100);
  const color = pct >= 80 ? "#22c55e" : pct >= 50 ? "#f59e0b" : "#ef4444";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <div style={{ width: 60, height: 5, background: "#2a2a2e", borderRadius: 3, overflow: "hidden" }}>
        <div style={{ width: `${pct}%`, height: "100%", borderRadius: 3, background: color, transition: "width 0.6s ease" }} />
      </div>
      <span style={{ fontSize: 12, fontWeight: 600, color, whiteSpace: "nowrap" }}>{pct}%</span>
    </div>
  );
}

function ConfidenceSmall({ value }) {
  if (value == null) return <span style={{ color: "#8a8a8f", fontSize: 12 }}>{"\u2014"}</span>;
  const pct = Math.round(value * 100);
  const color = pct >= 80 ? "#22c55e" : pct >= 50 ? "#f59e0b" : "#ef4444";
  return <span style={{ fontSize: 12, fontWeight: 600, color }}>{pct}%</span>;
}

/* ── Styles ── */
const shell = {
  maxWidth: 1060,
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
  margin: "0 0 24px",
  color: "#8a8a8f",
  fontSize: 15,
};

const sectionHeader = {
  marginBottom: 12,
};

const sectionTitle = {
  margin: 0,
  fontSize: 18,
  fontWeight: 600,
  color: "#f0f0f0",
};

const amberDot = {
  width: 8,
  height: 8,
  borderRadius: "50%",
  background: "#f59e0b",
  display: "inline-block",
  boxShadow: "0 0 8px rgba(245,158,11,0.4)",
};

const cyanDot = {
  width: 8,
  height: 8,
  borderRadius: "50%",
  background: "#0992C2",
  display: "inline-block",
  boxShadow: "0 0 8px rgba(9,146,194,0.4)",
};

const countBadgeAmber = {
  padding: "2px 8px",
  borderRadius: 999,
  fontSize: 12,
  fontWeight: 600,
  background: "rgba(245,158,11,0.12)",
  color: "#f59e0b",
  border: "1px solid rgba(245,158,11,0.25)",
};

const countBadgeCyan = {
  padding: "2px 8px",
  borderRadius: 999,
  fontSize: 12,
  fontWeight: 600,
  background: "rgba(9,146,194,0.12)",
  color: "#0992C2",
  border: "1px solid rgba(9,146,194,0.25)",
};

const emptyState = {
  padding: "40px 20px",
  textAlign: "center",
  color: "#8a8a8f",
  fontSize: 14,
  background: "#141416",
  borderRadius: 16,
  border: "1px solid #2a2a2e",
};

const reviewCardOuter = {
  background: "#141416",
  border: "1px solid rgba(245,158,11,0.2)",
  borderRadius: 16,
  overflow: "hidden",
};

const reviewCardHeader = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  padding: "14px 18px",
  cursor: "pointer",
  borderLeft: "3px solid #f59e0b",
};

const reviewCardBody = {
  padding: "0 18px 18px",
  borderTop: "1px solid #2a2a2e",
  paddingTop: 14,
};

const rowOuter = {
  background: "#141416",
  border: "1px solid #2a2a2e",
  borderRadius: 12,
  overflow: "hidden",
};

const rowHeader = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  padding: "12px 16px",
  cursor: "pointer",
  gap: 12,
};

const rowBody = {
  padding: "0 16px 16px",
  borderTop: "1px solid #2a2a2e",
  paddingTop: 12,
};

const detailGrid = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
  gap: 14,
};

const missingFieldsBox = {
  marginTop: 10,
  color: "#f59e0b",
  fontSize: 13,
  padding: "8px 12px",
  background: "rgba(245,158,11,0.08)",
  borderRadius: 8,
  border: "1px solid rgba(245,158,11,0.15)",
};

const replyBubble = {
  padding: "14px 18px",
  borderRadius: 12,
  background: "rgba(9, 146, 194, 0.06)",
  border: "1px solid rgba(9, 146, 194, 0.15)",
  color: "#e0e0e5",
  fontSize: 13,
  lineHeight: 1.7,
  whiteSpace: "pre-wrap",
};

function approveBtn(disabled) {
  return {
    padding: "8px 18px",
    borderRadius: 10,
    border: "1px solid rgba(34,197,94,0.3)",
    background: disabled ? "rgba(34,197,94,0.06)" : "rgba(34,197,94,0.12)",
    color: disabled ? "#8a8a8f" : "#22c55e",
    cursor: disabled ? "not-allowed" : "pointer",
    fontSize: 13,
    fontWeight: 600,
    transition: "all 0.15s ease",
    fontFamily: "'Inter', system-ui, sans-serif",
  };
}

function rejectBtn(disabled) {
  return {
    padding: "8px 18px",
    borderRadius: 10,
    border: "1px solid rgba(239,68,68,0.3)",
    background: disabled ? "rgba(239,68,68,0.06)" : "rgba(239,68,68,0.12)",
    color: disabled ? "#8a8a8f" : "#ef4444",
    cursor: disabled ? "not-allowed" : "pointer",
    fontSize: 13,
    fontWeight: 600,
    transition: "all 0.15s ease",
    fontFamily: "'Inter', system-ui, sans-serif",
  };
}

function escalateBtn(disabled) {
  return {
    padding: "8px 18px",
    borderRadius: 10,
    border: "1px solid rgba(245,158,11,0.3)",
    background: disabled ? "rgba(245,158,11,0.06)" : "rgba(245,158,11,0.12)",
    color: disabled ? "#8a8a8f" : "#f59e0b",
    cursor: disabled ? "not-allowed" : "pointer",
    fontSize: 13,
    fontWeight: 600,
    transition: "all 0.15s ease",
    fontFamily: "'Inter', system-ui, sans-serif",
  };
}

const errorBox = {
  marginBottom: 16,
  padding: "12px 16px",
  borderRadius: 12,
  background: "rgba(239, 68, 68, 0.08)",
  border: "1px solid rgba(239, 68, 68, 0.2)",
  color: "#ef4444",
  fontSize: 14,
};

const spinner = {
  width: 32,
  height: 32,
  border: "3px solid #2a2a2e",
  borderTopColor: "#0992C2",
  borderRadius: "50%",
  animation: "spin 0.8s linear infinite",
  margin: "0 auto",
};
