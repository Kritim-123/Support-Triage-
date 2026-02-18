import { useEffect, useState } from "react";
import { getJson } from "../api";

export default function DashboardPage({ onNavigate, role }) {
  const [data, setData] = useState({
    total: 0, triaged: 0, needs_review: 0, bugs: 0,
    in_progress: 0, solved: 0, escalated: 0, no_answer: 0,
  });
  const [metrics, setMetrics] = useState({
    duplicate_rate: 0,
    duplicate_count: 0,
    resolution_turnaround_hours: null,
    auto_triaged_rate: 0,
    auto_triaged_count: 0,
    total_tickets: 0,
    trend: [],
  });

  useEffect(() => {
    getJson("/api/stats")
      .then(setData)
      .catch(() => {}); // silently fallback to zeros
    getJson("/api/stats/metrics")
      .then(setMetrics)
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

      {/* Stats Section */}
      <div style={{ marginTop: 28 }}>
        <h2 style={{ fontSize: 18, fontWeight: 600, color: "#f0f0f0", margin: "0 0 12px" }}>
          Stats
        </h2>
        <div style={metricGrid}>
          <MetricCard
            title="Duplicate Rate"
            value={`${metrics.duplicate_rate.toFixed(1)}%`}
            sub={`${metrics.duplicate_count} duplicates`}
            progress={Math.max(0, 100 - metrics.duplicate_rate)}
            color="#f59e0b"
          />
          <MetricCard
            title="Resolution Turnaround"
            value={metrics.resolution_turnaround_hours == null ? "—" : `${metrics.resolution_turnaround_hours}h`}
            sub="Median time to outcome"
            progress={metrics.resolution_turnaround_hours == null ? 0 : Math.max(0, 100 - Math.min(100, (metrics.resolution_turnaround_hours / 48) * 100))}
            color="#22c55e"
          />
          <MetricCard
            title="Auto-Triaged"
            value={`${metrics.auto_triaged_rate.toFixed(1)}%`}
            sub={`${metrics.auto_triaged_count} tickets`}
            progress={metrics.auto_triaged_rate}
            color="#0AC4E0"
          />
        </div>
        <TrendGraph trend={metrics.trend || []} />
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

function MetricCard({ title, value, sub, progress, color }) {
  const p = Math.max(0, Math.min(100, progress || 0));
  return (
    <div style={metricCard}>
      <div style={{ fontSize: 13, color: "#8a8a8f" }}>{title}</div>
      <div style={{ fontSize: 28, fontWeight: 700, color, marginTop: 6 }}>{value}</div>
      <div style={{ fontSize: 12, color: "#8a8a8f", marginTop: 4 }}>{sub}</div>
      <div style={barTrack}>
        <div style={{ ...barFill, width: `${p}%`, background: `linear-gradient(90deg, ${color}, #0f172a)` }} />
      </div>
    </div>
  );
}

function TrendGraph({ trend }) {
  const maxVal = Math.max(1, ...trend.map((d) => Math.max(d.auto_triaged_rate || 0, d.duplicate_rate || 0)));
  return (
    <div style={trendCard}>
      <div style={{ fontSize: 14, fontWeight: 600, color: "#f0f0f0", marginBottom: 10 }}>
        7-Day Trend
      </div>
      {trend.length === 0 ? (
        <div style={{ color: "#8a8a8f", fontSize: 12 }}>No trend data yet.</div>
      ) : (
        <div style={trendGrid}>
          {trend.map((d) => (
            <div key={d.label} style={trendCol}>
              <div style={trendBarWrap}>
                <div style={{ ...trendBarDup, height: `${((d.duplicate_rate || 0) / maxVal) * 100}%` }} />
                <div style={{ ...trendBarAuto, height: `${((d.auto_triaged_rate || 0) / maxVal) * 100}%` }} />
              </div>
              <div style={trendLabel}>{d.label}</div>
            </div>
          ))}
        </div>
      )}
      <div style={{ display: "flex", gap: 14, marginTop: 10, fontSize: 12, color: "#8a8a8f" }}>
        <span><span style={{ ...legendDot, background: "#f59e0b" }} />Duplicate %</span>
        <span><span style={{ ...legendDot, background: "#0AC4E0" }} />Auto-triaged %</span>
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

const metricGrid = {
  display: "grid",
  gap: 12,
  gridTemplateColumns: "repeat(3, 1fr)",
};

const metricCard = {
  background: "#141416",
  border: "1px solid #2a2a2e",
  borderRadius: 12,
  padding: "16px 18px",
};

const barTrack = {
  marginTop: 10,
  height: 8,
  borderRadius: 999,
  background: "#202024",
  overflow: "hidden",
};

const barFill = {
  height: "100%",
  borderRadius: 999,
  transition: "width 0.35s ease",
};

const trendCard = {
  marginTop: 12,
  background: "#141416",
  border: "1px solid #2a2a2e",
  borderRadius: 12,
  padding: "14px 16px",
};

const trendGrid = {
  display: "grid",
  gridTemplateColumns: "repeat(7, 1fr)",
  gap: 8,
  alignItems: "end",
  height: 130,
};

const trendCol = {
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "end",
  gap: 6,
};

const trendBarWrap = {
  width: "100%",
  display: "flex",
  alignItems: "end",
  justifyContent: "center",
  gap: 3,
  height: 100,
};

const trendBarDup = {
  width: 9,
  minHeight: 2,
  borderRadius: 4,
  background: "#f59e0b",
  opacity: 0.85,
};

const trendBarAuto = {
  width: 9,
  minHeight: 2,
  borderRadius: 4,
  background: "#0AC4E0",
  opacity: 0.9,
};

const trendLabel = {
  fontSize: 11,
  color: "#8a8a8f",
};

const legendDot = {
  display: "inline-block",
  width: 8,
  height: 8,
  borderRadius: "50%",
  marginRight: 6,
};
