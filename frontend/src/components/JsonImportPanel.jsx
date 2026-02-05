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

  function setExample(key) {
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
      // allow re-upload same file
      e.target.value = "";
    }
  }

  return (
    <div style={{ padding: 16 }}>
      <h2 style={{ margin: "8px 0" }}>{label} Import</h2>
      <p style={{ marginTop: 0, color: "#444" }}>
        Paste a <b>JSON array</b> of {kind}. Validate first, then import to
        Elasticsearch.
      </p>

      <div
        style={{
          display: "flex",
          gap: 10,
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        <button onClick={setExample} style={btn()}>
          Load Example
        </button>

        <label
          style={{
            ...btn(),
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <span>Upload .json</span>
          <input
            type="file"
            accept=".json,application/json"
            onChange={handleFile}
            style={{ display: "none" }}
          />
        </label>

        <button onClick={validate} style={btn()}>
          Validate
        </button>

        <button
          onClick={importNow}
          disabled={loading}
          style={btnPrimary(loading)}
        >
          {loading ? "Importing..." : "Import"}
        </button>

        {parsedCount !== null && (
          <span style={{ color: "green" }}>✅ Parsed {parsedCount} items</span>
        )}
      </div>

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        style={editor()}
        placeholder="Paste JSON array here..."
      />

      {error && (
        <div style={alertBox("crimson")}>
          <b>❌ Error:</b> {error}
        </div>
      )}

      {stats && (
        <div style={alertBox("#0b5")}>
          <b>Import result:</b> received {stats.received}, success{" "}
          {stats.success}, errors {stats.errCount}
        </div>
      )}

      {result?.errors?.length ? (
        <details style={{ marginTop: 10 }}>
          <summary>View errors ({result.errors.length})</summary>
          <pre style={preBox()}>{JSON.stringify(result.errors, null, 2)}</pre>
        </details>
      ) : null}

      {result && (
        <details style={{ marginTop: 10 }}>
          <summary>View full response</summary>
          <pre style={preBox()}>{JSON.stringify(result, null, 2)}</pre>
        </details>
      )}
    </div>
  );
}

function btn() {
  return {
    padding: "10px 12px",
    borderRadius: 10,
    border: "1px solid #ddd",
    background: "white",
    cursor: "pointer",
  };
}

function btnPrimary(disabled) {
  return {
    ...btn(),
    border: "1px solid #222",
    background: disabled ? "#eee" : "#111",
    color: disabled ? "#666" : "white",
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
    marginTop: 8,
    padding: 12,
    borderRadius: 12,
    background: "#f7f7f7",
    border: "1px solid #eee",
    overflow: "auto",
  };
}
function editor() {
  return {
    width: "100%",
    maxWidth: "100%",
    boxSizing: "border-box",
    display: "block",
    padding: 12,
    borderRadius: 12,
    border: "1px solid #ddd",
    minHeight: 320,
    resize: "vertical",
    fontFamily:
      "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
    fontSize: 13,
    lineHeight: 1.45,
  };
}
