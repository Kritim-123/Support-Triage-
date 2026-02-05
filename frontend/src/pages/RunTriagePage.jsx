import { useState } from "react";
import { postJson } from "../api";

export default function RunTriagePage() {
  // mode: triage existing id OR create new ticket then triage
  const [mode, setMode] = useState("existing"); // "existing" | "new"

  // existing
  const [ticketId, setTicketId] = useState("T-1001");
  const [force, setForce] = useState(false);

  // new ticket fields
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [customer, setCustomer] = useState("");
  const [tags, setTags] = useState(""); // comma-separated

  const [loading, setLoading] = useState(false);
  const [out, setOut] = useState(null);
  const [err, setErr] = useState("");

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

    const tagList = tags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    try {
      // 1) create ticket
      const created = await postJson("/api/tickets", {
        subject: cleanSubject,
        description: cleanDescription,
        customer: customer.trim() || null,
        tags: tagList,
      });

      const newId = created.ticket_id;
      if (!newId)
        throw new Error("Backend did not return ticket_id from /api/tickets");

      // keep UI in sync
      setTicketId(newId);

      // 2) triage the new ticket
      const triaged = await postJson("/api/triage/run", {
        ticket_id: newId,
        force: true, // for new tickets, always force makes sense
      });

      setOut({ created, triaged });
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
        Triage an existing ticket ID, or create a new ticket and triage it
        immediately.
      </p>

      <div style={tabs()}>
        <button
          onClick={() => setMode("existing")}
          style={tabBtn(mode === "existing")}
          disabled={loading}
        >
          Existing Ticket
        </button>
        <button
          onClick={() => setMode("new")}
          style={tabBtn(mode === "new")}
          disabled={loading}
        >
          New Ticket
        </button>
      </div>

      {mode === "existing" ? (
        <div style={card()}>
          <div
            style={{
              display: "flex",
              gap: 10,
              flexWrap: "wrap",
              alignItems: "center",
            }}
          >
            <input
              value={ticketId}
              onChange={(e) => setTicketId(e.target.value)}
              placeholder="T-1001"
              style={field()} // use field() for consistent sizing
              disabled={loading}
            />

            <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input
                type="checkbox"
                checked={force}
                onChange={(e) => setForce(e.target.checked)}
                disabled={loading}
              />
              force
            </label>

            <button
              onClick={runExisting}
              disabled={loading}
              style={btnPrimary(loading)}
            >
              {loading ? "Running..." : "Run Agent"}
            </button>
          </div>
        </div>
      ) : (
        <div style={card()}>
          <div style={formGrid()}>
            <input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Subject (required)"
              style={field()}
              disabled={loading}
            />

            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Description (required)"
              style={textArea()}
              disabled={loading}
            />

            <div style={row2Responsive()}>
              <input
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
                placeholder="Customer (optional)"
                style={field()}
                disabled={loading}
              />

              <input
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="Tags (comma-separated, optional)"
                style={field()}
                disabled={loading}
              />
            </div>

            <div
              style={{
                display: "flex",
                gap: 10,
                flexWrap: "wrap",
                alignItems: "center",
              }}
            >
              <button
                onClick={createAndRun}
                disabled={loading}
                style={btnPrimary(loading)}
              >
                {loading ? "Creating..." : "Create & Run Agent"}
              </button>

              <span style={{ color: "#666" }}></span>
            </div>
          </div>
        </div>
      )}

      {err && <div style={{ color: "red" }}>{err}</div>}

      {out && (
        <div style={card()}>
          <h2 style={{ margin: "0 0 10px 0" }}>Output</h2>
          <pre style={preBox()}>{JSON.stringify(out, null, 2)}</pre>
        </div>
      )}
    </div>
  );
}

function shell() {
  return {
    maxWidth: 980,
    margin: "32px auto",
    padding: "0 16px",
    fontFamily: "system-ui",
    boxSizing: "border-box",
  };
}

function tabs() {
  return {
    display: "flex",
    gap: 10,
    marginTop: 10,
  };
}

function tabBtn(active) {
  return {
    padding: "10px 14px",
    borderRadius: 999,
    border: active ? "1px solid #111" : "1px solid #ddd",
    background: active ? "#111" : "#fff",
    color: active ? "#fff" : "#111",
    cursor: "pointer",
  };
}

function card() {
  return {
    width: "100%",
    maxWidth: 980,
    marginTop: 14,
    padding: 16,
    borderRadius: 16,
    border: "1px solid #eaeaea",
    background: "white",
    boxShadow: "0 1px 8px rgba(0,0,0,0.04)",
    boxSizing: "border-box",
  };
}

function formGrid() {
  return {
    display: "flex",
    flexDirection: "column",
    gap: 12,
    width: "100%",
  };
}

function field() {
  return {
    width: "100%",
    boxSizing: "border-box", // THIS is the big one
    padding: "12px 14px",
    borderRadius: 12,
    border: "1px solid #ddd",
    outline: "none",
    fontSize: 15,
    lineHeight: 1.4,
  };
}

function textArea() {
  return {
    ...field(),
    minHeight: 140,
    resize: "vertical",
  };
}

function row2() {
  return {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: 12,
    width: "100%",
  };
}

// Optional: mobile responsiveness without CSS files
function row2Responsive() {
  return {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
    gap: 12,
    width: "100%",
  };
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
