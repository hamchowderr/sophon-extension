import { useEffect, useState } from "react";
import browser from "webextension-polyfill";
import { getApiKey } from "@/lib/auth";
import type { ExtensionMessage } from "@/shared/messages";

// Phase-1 popup shell. URL paste + compress button. Renders an
// API-key-missing nag with a link to options when the user hasn't set
// one yet. Recent-jobs panel is a stub — wire up once the SW + client
// land in phase 1.

export function App() {
  const [apiKey, setApiKeyState] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    void getApiKey().then(setApiKeyState);
  }, []);

  async function onCompress(): Promise<void> {
    if (!url) return;
    setBusy(true);
    setMessage(null);
    try {
      const msg: ExtensionMessage = { type: "compress_url", url };
      const resp = await browser.runtime.sendMessage(msg);
      setMessage(`request sent: ${JSON.stringify(resp)}`);
    } catch (err) {
      setMessage(`error: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  if (apiKey === null) {
    return (
      <div className="root">
        <h1>SOPHON</h1>
        <p className="muted">No API key set.</p>
        <button onClick={() => browser.runtime.openOptionsPage()}>Open settings</button>
      </div>
    );
  }

  return (
    <div className="root">
      <h1>SOPHON</h1>
      <label htmlFor="url" className="muted">
        Video URL
      </label>
      <input
        id="url"
        type="url"
        placeholder="https://…/clip.mp4"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        disabled={busy}
      />
      <button onClick={onCompress} disabled={busy || !url}>
        {busy ? "Sending…" : "Compress with sophon-auto"}
      </button>
      {message && <p className="status">{message}</p>}
      <hr />
      <p className="muted small">Right-click any video or link on a page → "Compress with SOPHON".</p>
    </div>
  );
}
