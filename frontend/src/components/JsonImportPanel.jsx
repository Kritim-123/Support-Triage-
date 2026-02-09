import { useMemo, useState } from "react";
import { postJson } from "../api";

function safeJsonParse(text) {
  const data = JSON.parse(text);
  if (!Array.isArray(data)) {
    throw new Error("Top-level JSON must be an array of objects.");
  }
  return data;
}

export default function JsonImportPanel({ kind, label, endpoint, example }) {
  const [text, setText] = useState(example);
  const [parsedCount, setParsedCount] = useState(null);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  const stats = useMemo(() => {
    if (!result) return null;
    const errCount = Array.isArray(result.errors) ? result.errors.length : 0;
    return {
      success: result.success ?? 0,
      received: result.received ?? 0,
      errCount,
    };
  }, [result]);

  function setExampleData() {
    setText(example);
    setParsedCount(null);
    setError("");
    setResult(null);
  }

  function validate() {
    setError("");
    setResult(null);
    try {
      const data = safeJsonParse(text);
      setParsedCount(data.length);
    } catch (e) {
      setParsedCount(null);
      setError(e.message || "Invalid JSON");
    }
  }

  async function importNow() {
    setLoading(true);
    setError("");
    setResult(null);
    setParsedCount(null);

    try {
      const data = safeJsonParse(text);
      setParsedCount(data.length);
      const body = await postJson(endpoint, data);
      setResult(body);
    } catch (e) {
      setError(e.message || "Import failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    setResult(null);
    setParsedCount(null);

    try {
      const content = await file.text();
      setText(content);
      const data = safeJsonParse(content);
      setParsedCount(data.length);
    } catch (err) {
      setError(err.message || "Could not read/parse file");
    } finally {
      e.target.value = "";
    }
  }

  return (
    <div style={{ padding: 4 }}>
      <h2 style={{ margin: "0 0 4px", fontSize: 18, fontWeight: 600, color: "#f0f0f0" }}>
        {label} Import
      </h2>
      <p style={{ marginTop: 0, marginBottom: 16, color: "#8a8a8f", fontSize: 14 }}>
        Paste a <strong style={{ color: "#b0b0b5" }}>JSON array</strong> of {kind}. Validate first, then import.
      </p>

      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 14 }}>
        <button onClick={setExampleData} style={btn}>
          Load Example
        </button>

        <label style={{ ...btn, display: "inline-flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
          <span>Upload .json</span>
          <input
            type="file"
            accept=".json,application/json"
            onChange={handleFile}
            style={{ display: "none" }}
          />
        </label>

        <button onClick={validate} style={btn}>
          Validate
        </button>

        <button onClick={importNow} disabled={loading} style={btnPrimary(loading)}>
          {loading ? "Importing..." : "Import"}
        </button>

        {parsedCount !== null && (
          <span style={{ color: "#22c55e", fontSize: 13, fontWeight: 500 }}>
            {"\u2713"} Parsed {parsedCount} items
          </span>
        )}
      </div>

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        style={editor}
        placeholder="Paste JSON array here..."
        className="mono"
      />

      {error && (
        <div style={alertError}>
          <strong>Error:</strong> {error}
        </div>
      )}

      {stats && (
        <div style={alertSuccess}>
          <strong>Import result:</strong> received {stats.received}, success{" "}
          {stats.success}, errors {stats.errCount}
        </div>
      )}

      {result?.errors?.length ? (
        <details style={{ marginTop: 10 }}>
          <summary style={{ cursor: "pointer", color: "#8a8a8f", fontSize: 13 }}>
            View errors ({result.errors.length})
          </summary>
          <pre style={preBox} className="mono">{JSON.stringify(result.errors, null, 2)}</pre>
        </details>
      ) : null}

      {result && (
        <details style={{ marginTop: 10 }}>
          <summary style={{ cursor: "pointer", color: "#8a8a8f", fontSize: 13 }}>
            View full response
          </summary>
          <pre style={preBox} className="mono">{JSON.stringify(result, null, 2)}</pre>
        </details>
      )}
    </div>
  );
}

const btn = {
  padding: "8px 14px",
  borderRadius: 10,
  border: "1px solid #2a2a2e",
  background: "transparent",
  color: "#b0b0b5",
  cursor: "pointer",
  fontSize: 13,
  fontWeight: 500,
  transition: "all 0.15s ease",
  fontFamily: "'Inter', system-ui, sans-serif",
};

function btnPrimary(disabled) {
  return {
    ...btn,
    border: "none",
    background: disabled
      ? "rgba(9, 146, 194, 0.3)"
      : "linear-gradient(135deg, #0992C2, #0AC4E0)",
    color: disabled ? "#8a8a8f" : "white",
    fontWeight: 600,
    cursor: disabled ? "not-allowed" : "pointer",
  };
}

const editor = {
  width: "100%",
  display: "block",
  padding: 14,
  borderRadius: 12,
  border: "1px solid #2a2a2e",
  background: "#0a0a0b",
  color: "#e0e0e5",
  minHeight: 320,
  resize: "vertical",
  fontSize: 13,
  lineHeight: 1.5,
  outline: "none",
  transition: "border-color 0.2s ease",
};

const alertError = {
  marginTop: 14,
  padding: "12px 16px",
  borderRadius: 12,
  background: "rgba(239, 68, 68, 0.08)",
  border: "1px solid rgba(239, 68, 68, 0.2)",
  color: "#ef4444",
  fontSize: 13,
};

const alertSuccess = {
  marginTop: 14,
  padding: "12px 16px",
  borderRadius: 12,
  background: "rgba(34, 197, 94, 0.08)",
  border: "1px solid rgba(34, 197, 94, 0.2)",
  color: "#22c55e",
  fontSize: 13,
};

const preBox = {
  marginTop: 8,
  padding: 14,
  borderRadius: 12,
  background: "#0a0a0b",
  border: "1px solid #2a2a2e",
  overflow: "auto",
  color: "#b0b0b5",
  fontSize: 12,
  lineHeight: 1.5,
};
