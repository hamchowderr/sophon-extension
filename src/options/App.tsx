import { useEffect, useState } from "react";
import { clearApiKey, getApiKey, getBaseUrl, setApiKey, setBaseUrl } from "@/lib/auth";
import { acceptDisclaimer, clearDisclaimer, isDisclaimerAccepted } from "@/lib/disclaimer";
import { SophonLogo } from "@/popup/SophonLogo";

// Options page. API key + base URL + first-run disclaimer state.
// Both fields persist to chrome.storage.local on save.

export function App() {
  const [apiKey, setApiKeyInput] = useState("");
  const [baseUrl, setBaseUrlInput] = useState("");
  const [saved, setSaved] = useState(false);
  const [hasKey, setHasKey] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const [k, b, a] = await Promise.all([getApiKey(), getBaseUrl(), isDisclaimerAccepted()]);
      setHasKey(k !== null);
      setBaseUrlInput(b);
      setAccepted(a);
    })();
  }, []);

  async function onSave(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    // The API key rides on every request to this base URL. Refuse to
    // save a plaintext http:// endpoint (which would leak the key on the
    // wire) unless it's a localhost dev target.
    if (!isAllowedBaseUrl(baseUrl)) {
      setError(
        "Base URL must use https:// (http:// is only allowed for localhost/127.0.0.1). Your API key is sent on every request — plaintext would leak it.",
      );
      return;
    }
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
      <header style={styles.header}>
        <SophonLogo style={styles.logo} />
        <span style={styles.headerMuted}>Settings</span>
      </header>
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
          <span style={styles.muted}>Defaults to https://api.liqhtworks.xyz. Change only for staging or local dev.</span>
        </label>
        {error && <span style={{ color: "#a00", fontSize: 13 }}>{error}</span>}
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

      <hr style={styles.hr} />
      <h2 style={styles.h2}>Terms</h2>
      <p style={styles.muted}>
        By using this extension you confirm you own or have the right to process any content you
        submit. SOPHON uploads source bytes to our encoder and stores the encoded output in your
        account. You are responsible for compliance with the source site's terms of service.
      </p>
      <div style={styles.actions}>
        {accepted ? (
          <>
            <span style={{ color: "#080" }}>Accepted.</span>
            <button
              type="button"
              onClick={async () => {
                await clearDisclaimer();
                setAccepted(false);
              }}
            >
              Revoke
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={async () => {
              await acceptDisclaimer();
              setAccepted(true);
            }}
          >
            I accept the terms
          </button>
        )}
      </div>
    </main>
  );
}

function isAllowedBaseUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol === "https:") return true;
  // http:// only for localhost dev.
  if (url.protocol === "http:") {
    const h = url.hostname.toLowerCase();
    return h === "localhost" || h === "127.0.0.1" || h === "::1";
  }
  return false;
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
  muted: { color: "#888", fontSize: 12, lineHeight: 1.5 } as const,
  actions: { display: "flex", gap: 12, alignItems: "center" } as const,
  hr: { margin: "32px 0 16px", border: "none", borderTop: "1px solid #ddd" } as const,
  h2: { margin: "0 0 8px", fontSize: 16 } as const,
  header: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    marginBottom: 24,
  } as const,
  // aspect-ratio (not width: auto) — Chrome collapses SVGs with only a
  // viewBox to 0 width otherwise. 149.171 / 12 is the lockup's native
  // ratio.
  logo: { height: 20, aspectRatio: "149.171 / 12", color: "currentColor" } as const,
  headerMuted: { color: "#888", fontSize: 14 } as const,
};
