import { useEffect, useState } from "react";
import browser from "webextension-polyfill";
import { getApiKey } from "@/lib/auth";
import type { ExtensionMessage, JobProgress, RecentJob } from "@/shared/messages";

// Popup is short-lived (it gets torn down when the user clicks away).
// In-flight progress is broadcast from the SW via runtime.onMessage
// while we're open; once we close + reopen, we fall back to whatever
// the SW already persisted into chrome.storage.local via
// upsertRecentJob().

export function App() {
  const [apiKey, setApiKeyState] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState<JobProgress | null>(null);
  const [recent, setRecent] = useState<RecentJob[]>([]);

  useEffect(() => {
    void getApiKey().then(setApiKeyState);
    void refreshRecent();

    const onMessage = (msg: unknown): void => {
      const m = msg as ExtensionMessage;
      if (m?.type !== "job_progress") return;
      setCurrent(m.progress);
      if (m.progress.stage === "completed" || m.progress.stage === "failed") {
        setBusy(false);
        void refreshRecent();
      }
    };
    browser.runtime.onMessage.addListener(onMessage);
    return () => browser.runtime.onMessage.removeListener(onMessage);
  }, []);

  async function refreshRecent(): Promise<void> {
    try {
      const resp = (await browser.runtime.sendMessage({
        type: "list_recent_jobs",
      } satisfies ExtensionMessage)) as { jobs: RecentJob[] };
      setRecent(resp.jobs ?? []);
    } catch {
      /* SW may be cold-starting */
    }
  }

  async function onCompress(): Promise<void> {
    if (!url) return;
    setBusy(true);
    setCurrent({ stage: "fetching", percent: 0 });
    const msg: ExtensionMessage = { type: "compress_url", url };
    await browser.runtime.sendMessage(msg);
    // Reply is just { ok: true }; real progress arrives via the
    // runtime.onMessage listener above.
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
        {busy ? stageLabel(current?.stage ?? "fetching") : "Compress with sophon-auto"}
      </button>

      {current && busy && (
        <div className="status">
          <div className="status-line">
            <span>{stageLabel(current.stage)}</span>
            <span className="muted">{current.percent}%</span>
          </div>
          <div className="bar">
            <div className="bar-fill" style={{ width: `${current.percent}%` }} />
          </div>
        </div>
      )}

      {current?.stage === "failed" && (
        <p className="status error">{current.errorDetail ?? "Failed"}</p>
      )}

      {recent.length > 0 && (
        <>
          <hr />
          <h2 className="muted small">Recent</h2>
          <ul className="recent">
            {recent.slice(0, 5).map((j) => (
              <li key={j.id}>
                <span className="filename">{j.filename}</span>
                <span className="muted small">
                  {j.stage === "completed" && j.savedPercent != null
                    ? `−${j.savedPercent.toFixed(0)}%`
                    : stageLabel(j.stage)}
                </span>
                {j.outputUrl && (
                  <a href={j.outputUrl} target="_blank" rel="noreferrer">
                    open
                  </a>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      <hr />
      <p className="muted small">Right-click any video or link → "Compress with SOPHON".</p>
    </div>
  );
}

function stageLabel(stage: JobProgress["stage"]): string {
  switch (stage) {
    case "fetching":
      return "Fetching source…";
    case "uploading":
      return "Uploading…";
    case "queued":
      return "Queued";
    case "encoding":
      return "Encoding…";
    case "muxing":
      return "Wrapping container…";
    case "finalizing":
      return "Finalizing…";
    case "downloading":
      return "Downloading…";
    case "completed":
      return "Completed";
    case "failed":
      return "Failed";
  }
}
