import { useEffect, useState } from "react";
import { getJson } from "../api";

export default function DashboardPage({ onNavigate, role }) {
  const [data, setData] = useState({
    total: 0, triaged: 0, needs_review: 0, bugs: 0,
    in_progress: 0, solved: 0, escalated: 0, no_answer: 0,
  });

  useEffect(() => {
    getJson("/api/stats")
      .then(setData)
      .catch(() => {}); // silently fallback to zeros
  }, []);

  const isAdmin = role === "admin";

  const adminStats = [
    { label: "Total Tickets", value: data.total, color: "#0992C2" },
    { label: "Needs Review", value: data.needs_review, color: "#f59e0b" },
    { label: "In Progress", value: data.in_progress, color: "#3b82f6" },
    { label: "Escalated", value: data.escalated, color: "#ef4444" },
    { label: "Solved", value: data.solved, color: "#22c55e" },
    { label: "Bugs Found", value: data.bugs, color: "#a855f7" },
  ];

  const employeeStats = [
    { label: "Ready to Work", value: data.triaged, color: "#0AC4E0" },
    { label: "In Progress", value: data.in_progress, color: "#f59e0b" },
    { label: "Solved", value: data.solved, color: "#22c55e" },
    { label: "No Answer", value: data.no_answer, color: "#8a8a8f" },
  ];

  const stats = isAdmin ? adminStats : employeeStats;

  return (
    <div style={shell}>
      {/* Hero */}
      <div style={hero}>
        <div style={{ position: "relative", zIndex: 1 }}>
          <h1 style={heroTitle}>
            <span style={gradientText}>AI-Powered</span> Support {isAdmin ? "Triage" : "Resolution"}
          </h1>
          <p style={heroSub}>
            {isAdmin
              ? "Automatically classify, prioritize, and route support tickets using intelligent agents and your knowledge base."
              : "Resolve assigned tickets with AI-powered context from your knowledge base and past resolutions."}
          </p>
        </div>
        {/* Decorative SVG */}
        <svg
          width="200"
          height="160"
          viewBox="0 0 200 160"
          fill="none"
          style={{
            position: "absolute",
            right: 40,
            top: "50%",
            transform: "translateY(-50%)",
            opacity: 0.25,
            animation: "float 6s ease-in-out infinite",
          }}
        >
          <circle cx="40" cy="40" r="6" fill="#0992C2" />
          <circle cx="100" cy="20" r="4" fill="#0AC4E0" />
          <circle cx="160" cy="50" r="5" fill="#0992C2" />
          <circle cx="80" cy="100" r="7" fill="#0AC4E0" />
          <circle cx="140" cy="120" r="4" fill="#0992C2" />
          <circle cx="50" cy="130" r="3" fill="#0AC4E0" />
          <line x1="40" y1="40" x2="100" y2="20" stroke="#0992C2" strokeWidth="1" opacity="0.5" />
          <line x1="100" y1="20" x2="160" y2="50" stroke="#0AC4E0" strokeWidth="1" opacity="0.5" />
          <line x1="40" y1="40" x2="80" y2="100" stroke="#0AC4E0" strokeWidth="1" opacity="0.4" />
          <line x1="80" y1="100" x2="140" y2="120" stroke="#0992C2" strokeWidth="1" opacity="0.4" />
          <line x1="160" y1="50" x2="140" y2="120" stroke="#0AC4E0" strokeWidth="1" opacity="0.3" />
          <line x1="80" y1="100" x2="50" y2="130" stroke="#0992C2" strokeWidth="1" opacity="0.3" />
        </svg>
      </div>

      {/* Stats Grid */}
      <div style={{ ...statsGrid, gridTemplateColumns: `repeat(${stats.length > 4 ? 3 : stats.length}, 1fr)` }}>
        {stats.map((s, i) => (
          <div
            key={s.label}
            style={{
              ...statCard,
              animationDelay: `${i * 0.08}s`,
            }}
          >
            <div style={{ fontSize: 13, color: "#8a8a8f", marginBottom: 8 }}>
              {s.label}
            </div>
            <div style={{ fontSize: 32, fontWeight: 700, color: s.color }}>
              {s.value}
            </div>
          </div>
        ))}
      </div>

      {/* Quick Actions */}
      <div style={{ marginTop: 32 }}>
        <h2 style={{ fontSize: 18, fontWeight: 600, color: "#f0f0f0", margin: "0 0 16px" }}>
          Quick Actions
        </h2>
        <div style={{ display: "grid", gridTemplateColumns: isAdmin ? "1fr 1fr" : "1fr", gap: 16 }}>
          {isAdmin ? (
            <>
              <button
                onClick={() => onNavigate("import")}
                style={actionCard}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = "#0992C2";
                  e.currentTarget.style.background = "rgba(9, 146, 194, 0.06)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = "#2a2a2e";
                  e.currentTarget.style.background = "#141416";
                }}
              >
                <span style={{ fontSize: 28, marginBottom: 8 }}>{"\u21E9"}</span>
                <span style={{ fontSize: 15, fontWeight: 600, color: "#f0f0f0" }}>
                  Import Data
                </span>
                <span style={{ fontSize: 13, color: "#8a8a8f", marginTop: 4 }}>
                  Add tickets, KB docs, and resolutions
                </span>
              </button>

              <button
                onClick={() => onNavigate("triage")}
                style={actionCard}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = "#0AC4E0";
                  e.currentTarget.style.background = "rgba(10, 196, 224, 0.06)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = "#2a2a2e";
                  e.currentTarget.style.background = "#141416";
                }}
              >
                <span style={{ fontSize: 28, marginBottom: 8 }}>{"\u26A1"}</span>
                <span style={{ fontSize: 15, fontWeight: 600, color: "#f0f0f0" }}>
                  Run Triage
                </span>
                <span style={{ fontSize: 13, color: "#8a8a8f", marginTop: 4 }}>
                  Classify and route a support ticket
                </span>
              </button>
            </>
          ) : (
            <button
              onClick={() => onNavigate("my-tickets")}
              style={actionCard}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = "#0AC4E0";
                e.currentTarget.style.background = "rgba(10, 196, 224, 0.06)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = "#2a2a2e";
                e.currentTarget.style.background = "#141416";
              }}
            >
              <span style={{ fontSize: 28, marginBottom: 8 }}>{"\u2637"}</span>
              <span style={{ fontSize: 15, fontWeight: 600, color: "#f0f0f0" }}>
                My Tickets
              </span>
              <span style={{ fontSize: 13, color: "#8a8a8f", marginTop: 4 }}>
                View and resolve your assigned tickets
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

const shell = {
  maxWidth: 960,
  margin: "0 auto",
  padding: "40px 24px",
  fontFamily: "'Inter', system-ui, sans-serif",
  animation: "fadeIn 0.4s ease",
};

const hero = {
  position: "relative",
  padding: "48px 40px",
  borderRadius: 20,
  background: "linear-gradient(135deg, rgba(9,146,194,0.08), rgba(10,196,224,0.08))",
  border: "1px solid #2a2a2e",
  overflow: "hidden",
  marginBottom: 32,
};

const heroTitle = {
  fontSize: 36,
  fontWeight: 700,
  lineHeight: 1.2,
  margin: "0 0 12px",
  color: "#f0f0f0",
};

const gradientText = {
  background: "linear-gradient(135deg, #0992C2, #0AC4E0)",
  WebkitBackgroundClip: "text",
  WebkitTextFillColor: "transparent",
};

const heroSub = {
  fontSize: 16,
  color: "#8a8a8f",
  margin: 0,
  maxWidth: 480,
  lineHeight: 1.6,
};

const statsGrid = {
  display: "grid",
  gap: 16,
};

const statCard = {
  background: "#141416",
  border: "1px solid #2a2a2e",
  borderRadius: 14,
  padding: "20px 24px",
  animation: "slideUp 0.4s ease both",
};

const actionCard = {
  display: "flex",
  flexDirection: "column",
  alignItems: "flex-start",
  padding: "24px 28px",
  background: "#141416",
  border: "1px solid #2a2a2e",
  borderRadius: 14,
  cursor: "pointer",
  transition: "all 0.2s ease",
  textAlign: "left",
  fontFamily: "'Inter', system-ui, sans-serif",
};
