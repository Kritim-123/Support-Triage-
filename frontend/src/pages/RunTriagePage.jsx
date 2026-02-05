
import { useState } from "react";
import { postJson } from "../api";

export default function RunTriagePage() {
  const [ticketId, setTicketId] = useState("T-1001");
  const [force, setForce] = useState(false);
  const [loading, setLoading] = useState(false);
  const [out, setOut] = useState(null);
  const [err, setErr] = useState("");

  async function run() {
    setLoading(true);
    setErr("");
    setOut(null);
    try {
      const res = await postJson("/api/triage/run", { ticket_id: ticketId, force });
      setOut(res);
    } catch (e) {
      setErr(e.message || "Failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={shell()}>
      <h1 style={{ margin: "8px 0" }}>Run Triage</h1>
      <p style={{ marginTop: 0, color: "#444" }}>
        Pick a ticket ID and run the agent. (Requires backend endpoint.)
      </p>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <input
          value={ticketId}
          onChange={(e) => setTicketId(e.target.value)}
          placeholder="T-1001"
          style={input()}
        />
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} />
          force
        </label>
        <button onClick={run} disabled={loading} style={btnPrimary(loading)}>
          {loading ? "Running..." : "Run Agent"}
        </button>
      </div>

      {err && <div style={alertBox("crimson")}>❌ {err}</div>}

      {out && (
        <pre style={preBox()}>{JSON.stringify(out, null, 2)}</pre>
      )}
    </div>
  );
}

function shell() {
  return { maxWidth: 980, margin: "32px auto", padding: "0 16px", fontFamily: "system-ui" };
}
function input() {
  return { padding: "10px 12px", borderRadius: 10, border: "1px solid #ddd", minWidth: 220 };
}
function btnPrimary(disabled) {
  return {
    padding: "10px 14px",
    borderRadius: 10,
    border: "1px solid #222",
    background: disabled ? "#eee" : "#111",
    color: disabled ? "#666" : "white",
    cursor: disabled ? "not-allowed" : "pointer",
  };
}
function alertBox(color) {
  return {
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    border: `1px solid ${color}`,
    background: "#fafafa",
  };
}
function preBox() {
  return {
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    background: "#f7f7f7",
    border: "1px solid #eee",
    overflow: "auto",
  };
}
