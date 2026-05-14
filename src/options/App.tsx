import { useEffect, useState } from "react";
import { clearApiKey, getApiKey, getBaseUrl, setApiKey, setBaseUrl } from "@/lib/auth";

// Options page. API key + base URL (for staging / local-dev pointing).
// Both fields persist to chrome.storage.local on save.

export function App() {
  const [apiKey, setApiKeyInput] = useState("");
  const [baseUrl, setBaseUrlInput] = useState("");
  const [saved, setSaved] = useState(false);
  const [hasKey, setHasKey] = useState(false);

  useEffect(() => {
    void (async () => {
      const [k, b] = await Promise.all([getApiKey(), getBaseUrl()]);
      setHasKey(k !== null);
      setBaseUrlInput(b);
    })();
  }, []);

  async function onSave(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    await Promise.all([apiKey ? setApiKey(apiKey) : Promise.resolve(), setBaseUrl(baseUrl)]);
    setHasKey(true);
    setApiKeyInput("");
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  async function onClear(): Promise<void> {
    await clearApiKey();
    setHasKey(false);
    setApiKeyInput("");
  }

  return (
    <main style={styles.main}>
      <h1>SOPHON — Settings</h1>
      <form onSubmit={onSave} style={styles.form}>
        <label style={styles.label}>
          API key
          <input
            type="password"
            placeholder={hasKey ? "•••••••• (stored)" : "sophon-… paste here"}
            value={apiKey}
            onChange={(e) => setApiKeyInput(e.target.value)}
            style={styles.input}
            autoComplete="off"
          />
          <span style={styles.muted}>
            Create one in your{" "}
            <a href="https://sophon.rs/account/general" target="_blank" rel="noreferrer">
              account settings
            </a>
            .
          </span>
        </label>
        <label style={styles.label}>
          API base URL
          <input
            type="url"
            value={baseUrl}
            onChange={(e) => setBaseUrlInput(e.target.value)}
            style={styles.input}
            required
          />
          <span style={styles.muted}>Defaults to https://api.sophon.rs. Change only for staging or local dev.</span>
        </label>
        <div style={styles.actions}>
          <button type="submit">Save</button>
          {hasKey && (
            <button type="button" onClick={onClear} style={{ background: "#a00" }}>
              Clear API key
            </button>
          )}
          {saved && <span style={{ color: "#080" }}>Saved.</span>}
        </div>
      </form>
    </main>
  );
}

const styles = {
  main: {
    maxWidth: 560,
    margin: "40px auto",
    padding: "0 16px",
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
  } as const,
  form: { display: "flex", flexDirection: "column", gap: 20 } as const,
  label: { display: "flex", flexDirection: "column", gap: 6 } as const,
  input: {
    padding: "8px 10px",
    border: "1px solid #ccc",
    borderRadius: 4,
    fontSize: 14,
  } as const,
  muted: { color: "#888", fontSize: 12 } as const,
  actions: { display: "flex", gap: 12, alignItems: "center" } as const,
};
