import { useEffect, useState } from "react";
import { getJson } from "../api";

export default function MyTicketsPage({ onOpenResolve }) {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  useEffect(() => {
    setLoading(true);
    setErr("");
    getJson("/api/tickets/queue")
      .then((res) => setTickets(res.tickets || []))
      .catch((e) => setErr(e.message || "Failed to load tickets"))
      .finally(() => setLoading(false));
  }, []);

  const inProgress = tickets.filter((t) => t.status === "in_progress");
  const readyToWork = tickets.filter((t) => t.status === "triaged");

  return (
    <div style={shell}>
      <div style={{ animation: "fadeIn 0.4s ease" }}>
        <h1 style={pageTitle}>My Tickets</h1>
        <p style={pageDesc}>
          Your assigned tickets. Open Resolve Assist to get AI-powered help resolving them.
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
            {/* In Progress */}
            <section style={{ marginBottom: 32 }}>
              <div style={sectionHeader}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={amberDot} />
                  <h2 style={sectionTitle}>In Progress</h2>
                  <span style={countBadgeAmber}>{inProgress.length}</span>
                </div>
              </div>

              {inProgress.length === 0 ? (
                <div style={emptyState}>No tickets in progress.</div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {inProgress.map((t) => (
                    <TicketCard key={t.ticket_id} ticket={t} onOpenResolve={onOpenResolve} />
                  ))}
                </div>
              )}
            </section>

            {/* Ready to Work */}
            <section>
              <div style={sectionHeader}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={cyanDot} />
                  <h2 style={sectionTitle}>Ready to Work</h2>
                  <span style={countBadgeCyan}>{readyToWork.length}</span>
                </div>
              </div>

              {readyToWork.length === 0 ? (
                <div style={emptyState}>No tickets ready to work on.</div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {readyToWork.map((t) => (
                    <TicketCard key={t.ticket_id} ticket={t} onOpenResolve={onOpenResolve} />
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

function TicketCard({ ticket, onOpenResolve }) {
  const t = ticket;
  const pct = t.confidence != null ? Math.round(t.confidence * 100) : null;
  const confColor = pct >= 80 ? "#22c55e" : pct >= 50 ? "#f59e0b" : "#ef4444";

  return (
    <div style={cardOuter}>
      <div style={cardRow}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flex: 1, minWidth: 0 }}>
          <span style={{ fontWeight: 600, color: "#f0f0f0", fontSize: 13, whiteSpace: "nowrap" }}>
            {t.ticket_id}
          </span>
          <span style={{
            color: "#b0b0b5",
            fontSize: 13,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}>
            {t.subject || t.text?.split("\n")[0]?.replace("Subject:", "").trim() || "No subject"}
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
          {t.category && <CategoryBadge category={t.category} />}
          {t.priority && <PriorityBadge priority={t.priority} />}
          {pct != null && (
            <span style={{ fontSize: 12, fontWeight: 600, color: confColor }}>{pct}%</span>
          )}
          <button
            onClick={() => onOpenResolve(t.ticket_id)}
            style={resolveBtn}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "rgba(10, 196, 224, 0.2)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "rgba(10, 196, 224, 0.12)";
            }}
          >
            Open Resolve Assist
          </button>
        </div>
      </div>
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
      {priority}
    </span>
  );
}

function CategoryBadge({ category }) {
  return (
    <span style={{
      padding: "2px 8px",
      borderRadius: 6,
      fontSize: 11,
      fontWeight: 600,
      background: "rgba(138,138,143,0.12)",
      border: "1px solid rgba(138,138,143,0.2)",
      color: "#b0b0b5",
      whiteSpace: "nowrap",
    }}>
      {category}
    </span>
  );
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

const sectionHeader = { marginBottom: 12 };
const sectionTitle = { margin: 0, fontSize: 18, fontWeight: 600, color: "#f0f0f0" };

const amberDot = {
  width: 8, height: 8, borderRadius: "50%", background: "#f59e0b",
  display: "inline-block", boxShadow: "0 0 8px rgba(245,158,11,0.4)",
};

const cyanDot = {
  width: 8, height: 8, borderRadius: "50%", background: "#0AC4E0",
  display: "inline-block", boxShadow: "0 0 8px rgba(10,196,224,0.4)",
};

const countBadgeAmber = {
  padding: "2px 8px", borderRadius: 999, fontSize: 12, fontWeight: 600,
  background: "rgba(245,158,11,0.12)", color: "#f59e0b",
  border: "1px solid rgba(245,158,11,0.25)",
};

const countBadgeCyan = {
  padding: "2px 8px", borderRadius: 999, fontSize: 12, fontWeight: 600,
  background: "rgba(10,196,224,0.12)", color: "#0AC4E0",
  border: "1px solid rgba(10,196,224,0.25)",
};

const emptyState = {
  padding: "40px 20px", textAlign: "center", color: "#8a8a8f", fontSize: 14,
  background: "#141416", borderRadius: 16, border: "1px solid #2a2a2e",
};

const cardOuter = {
  background: "#141416",
  border: "1px solid #2a2a2e",
  borderRadius: 12,
  overflow: "hidden",
};

const cardRow = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  padding: "12px 16px",
  gap: 12,
};

const resolveBtn = {
  padding: "6px 14px",
  borderRadius: 8,
  border: "1px solid rgba(10,196,224,0.3)",
  background: "rgba(10,196,224,0.12)",
  color: "#0AC4E0",
  fontSize: 12,
  fontWeight: 600,
  cursor: "pointer",
  transition: "all 0.15s ease",
  fontFamily: "'Inter', system-ui, sans-serif",
  whiteSpace: "nowrap",
};

const errorBox = {
  marginBottom: 16, padding: "12px 16px", borderRadius: 12,
  background: "rgba(239, 68, 68, 0.08)", border: "1px solid rgba(239, 68, 68, 0.2)",
  color: "#ef4444", fontSize: 14,
};

const spinner = {
  width: 32, height: 32, border: "3px solid #2a2a2e", borderTopColor: "#0992C2",
  borderRadius: "50%", animation: "spin 0.8s linear infinite", margin: "0 auto",
};
