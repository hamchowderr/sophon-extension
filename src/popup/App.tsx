import { useEffect, useState } from "react";
import browser from "webextension-polyfill";
import { getApiKey } from "@/lib/auth";
import { acceptDisclaimer, isDisclaimerAccepted } from "@/lib/disclaimer";
import type {
  CapturedPageVideo,
  ExtensionMessage,
  JobProgress,
  RecentJob,
} from "@/shared/messages";
import { SophonLogo } from "./SophonLogo";

// Popup is short-lived (it gets torn down when the user clicks away).
// In-flight progress is broadcast from the SW via runtime.onMessage
// while we're open; once we close + reopen, we fall back to whatever
// the SW already persisted into chrome.storage.local via
// upsertRecentJob().

export function App() {
  const [apiKey, setApiKeyState] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<boolean | null>(null);
  const [agreeChecked, setAgreeChecked] = useState(false);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState<JobProgress | null>(null);
  const [recent, setRecent] = useState<RecentJob[]>([]);
  const [pageVideo, setPageVideo] = useState<CapturedPageVideo | null>(null);

  useEffect(() => {
    void getApiKey().then(setApiKeyState);
    void isDisclaimerAccepted().then(setAccepted);
    void refreshRecent();
    void refreshPageVideo();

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

  async function refreshPageVideo(): Promise<void> {
    try {
      const resp = (await browser.runtime.sendMessage({
        type: "get_active_page_video",
      } satisfies ExtensionMessage)) as CapturedPageVideo | null;
      setPageVideo(resp);
    } catch {
      /* SW may be cold-starting */
    }
  }

  async function onCompress(targetUrl?: string): Promise<void> {
    const u = targetUrl ?? url;
    if (!u) return;
    setBusy(true);
    setCurrent({ stage: "fetching", percent: 0 });
    const msg: ExtensionMessage = { type: "compress_url", url: u };
    await browser.runtime.sendMessage(msg);
    // Reply is just { ok: true }; real progress arrives via the
    // runtime.onMessage listener above.
  }

  if (apiKey === null) {
    return (
      <div className="root">
        <SophonLogo className="logo" />
        <p className="muted">No API key set.</p>
        <button onClick={() => browser.runtime.openOptionsPage()}>Open settings</button>
      </div>
    );
  }

  if (accepted === false) {
    return (
      <div className="root">
        <SophonLogo className="logo" />
        <p className="small">
          Before you can compress any video, please confirm you own this content or have the right to
          process it.
        </p>
        <p className="muted small">
          SOPHON uploads the source bytes to our encoder and stores the encoded output in your account.
          You are responsible for ensuring you have permission to use any third-party material.
        </p>
        <label className="agree">
          <input
            type="checkbox"
            checked={agreeChecked}
            onChange={(e) => setAgreeChecked(e.target.checked)}
          />
          I have the right to compress content I submit through this extension.
        </label>
        <button
          disabled={!agreeChecked}
          onClick={async () => {
            await acceptDisclaimer();
            setAccepted(true);
          }}
        >
          Accept and continue
        </button>
      </div>
    );
  }

  return (
    <div className="root">
      <SophonLogo className="logo" />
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
      <button onClick={() => void onCompress()} disabled={busy || !url}>
        {busy ? stageLabel(current?.stage ?? "fetching") : "Compress with sophon-auto"}
      </button>

      {pageVideo && !busy && (
        <div className="page-video-hint">
          <span className="muted small">
            Video detected on this page ({pageVideo.kind === "hls" ? "HLS stream" : "direct MP4"}):
          </span>
          <span className="filename" title={pageVideo.url}>
            {filenameFromUrl(pageVideo.url)}
          </span>
          <button
            className="link-button"
            onClick={() => void onCompress(pageVideo.url)}
          >
            compress
          </button>
        </div>
      )}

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
                {j.stage === "completed" && (
                  // Trigger chrome.downloads.download via the SW so the
                  // Authorization header rides on the API request. A
                  // plain anchor click would 401 — browser navigation
                  // can't set request headers.
                  <button
                    className="link-button"
                    onClick={() =>
                      void browser.runtime.sendMessage({
                        type: "redownload_job",
                        jobId: j.id,
                      } satisfies ExtensionMessage)
                    }
                  >
                    download
                  </button>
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

function filenameFromUrl(u: string): string {
  try {
    const parsed = new URL(u);
    const last = parsed.pathname.split("/").filter(Boolean).pop();
    return last ? decodeURIComponent(last) : parsed.hostname;
  } catch {
    return u;
  }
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
