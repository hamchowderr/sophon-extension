import browser from "webextension-polyfill";
import { getApiKey } from "@/lib/auth";
import { runCompressJob } from "@/lib/runner";
import { listRecentJobs, upsertRecentJob } from "@/lib/recent-jobs";
import { isDisclaimerAccepted } from "@/lib/disclaimer";
import {
  getCapturedVideoForActiveTab,
  startPageVideoSnooper,
} from "@/lib/page-video-snooper";
import type { ExtensionMessage, JobProgress, RecentJob } from "@/shared/messages";

// Register the webRequest listener on every SW spin-up. Idempotent —
// the snooper guards against double-registration.
startPageVideoSnooper();

// MV3 service worker.
//
// Lifecycle notes:
//   - Chrome kills idle SWs after ~30s. While runCompressJob is
//     awaiting fetch/upload/poll calls, the SW counts as "active"
//     and is not killed. A serial await chain comfortably outlasts
//     normal-sized uploads + encodes.
//   - For very large files (multi-GB) or slow networks, an offscreen
//     document via chrome.offscreen.createDocument() would provide
//     a stronger keepalive guarantee. Phase 1 ships without it; we
//     can add it if real-world telemetry shows premature SW kills.
//   - Recent jobs are persisted to chrome.storage.local so the
//     popup can show history even after the SW recycles.

const MENU_ID_LINK = "sophon-compress-link";
const MENU_ID_VIDEO = "sophon-compress-video";

browser.runtime.onInstalled.addListener(async () => {
  await browser.contextMenus.removeAll();
  browser.contextMenus.create({
    id: MENU_ID_LINK,
    title: "Compress with SOPHON",
    contexts: ["link"],
  });
  browser.contextMenus.create({
    id: MENU_ID_VIDEO,
    title: "Compress this video with SOPHON",
    contexts: ["video"],
  });
});

browser.contextMenus.onClicked.addListener(async (info) => {
  if (info.menuItemId === MENU_ID_LINK && info.linkUrl) {
    void handleCompressRequest({ url: info.linkUrl });
  } else if (info.menuItemId === MENU_ID_VIDEO && info.srcUrl) {
    void handleCompressRequest({ url: info.srcUrl });
  }
});

browser.runtime.onMessage.addListener((msg: unknown) => {
  return handleMessage(msg as ExtensionMessage);
});

async function handleMessage(msg: ExtensionMessage): Promise<unknown> {
  switch (msg.type) {
    case "compress_url":
      void handleCompressRequest({ url: msg.url, filename: msg.filename });
      return { ok: true };

    case "compress_video_element":
      void handleCompressRequest({ url: msg.src, filename: msg.filename });
      return { ok: true };

    case "list_recent_jobs":
      return { jobs: await listRecentJobs() };

    case "get_active_page_video":
      return await getCapturedVideoForActiveTab();

    case "redownload_job":
      return await handleRedownload(msg.jobId);

    case "discover_videos":
      // Forwarded to the content script — discovery runs in-page.
      try {
        return await browser.tabs.sendMessage(msg.tabId, msg);
      } catch {
        return [];
      }

    case "job_progress":
      // Broadcasts from the SW to itself end up here when the popup
      // is the originator; treat as no-op.
      return undefined;
  }
}

async function handleCompressRequest(req: { url: string; filename?: string }): Promise<void> {
  // Gate every entry point (popup button + context-menu click) on the
  // first-run rights disclaimer. Popup handles its own inline accept
  // UI before sending the message in the first place; this branch only
  // fires when the user hits the context menu without having opened
  // the popup yet.
  if (!(await isDisclaimerAccepted())) {
    await browser.runtime.openOptionsPage();
    const progress: JobProgress = {
      stage: "failed",
      percent: 0,
      filename: req.filename,
      errorDetail: "Open SOPHON settings and accept the terms first.",
    };
    await broadcastProgress(progress);
    return;
  }

  try {
    await runCompressJob({
      sourceUrl: req.url,
      filename: req.filename,
      onProgress: async (progress) => {
        await broadcastProgress(progress);
        await persistProgress(progress);
      },
    });
  } catch (err) {
    const errorDetail = (err as Error).message ?? "unknown_error";
    console.error("[sophon] compress failed", errorDetail);
    const progress: JobProgress = {
      stage: "failed",
      percent: 0,
      filename: req.filename,
      errorDetail,
    };
    await broadcastProgress(progress);
    await persistProgress(progress);
  }
}

async function broadcastProgress(progress: JobProgress): Promise<void> {
  // No-throw broadcast — `sendMessage` rejects when no receiver is
  // listening (popup closed). That's expected.
  try {
    await browser.runtime.sendMessage({ type: "job_progress", progress });
  } catch {
    /* no listener */
  }
}

async function handleRedownload(jobId: string): Promise<{ ok: boolean; error?: string }> {
  // Same trick the runner uses on initial completion: chrome.downloads
  // gets called with the API output URL and the Authorization header
  // set via its `headers` option. The download API follows the 302 to
  // B2 and writes to disk. We deliberately do NOT expose the presigned
  // B2 URL to the popup or to chrome.storage — keeping the auth-needing
  // path on the SW side is what makes outputs un-shareable as plain URLs.
  try {
    const apiKey = await getApiKey();
    if (!apiKey) return { ok: false, error: "no_api_key" };
    const jobs = await listRecentJobs();
    const job = jobs.find((j) => j.id === jobId);
    if (!job?.outputUrl) return { ok: false, error: "no_output_url" };
    await chrome.downloads.download({
      url: job.outputUrl,
      filename: `sophon-${job.filename}`,
      headers: [{ name: "Authorization", value: `Bearer ${apiKey}` }],
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

async function persistProgress(progress: JobProgress): Promise<void> {
  // Only persist once we have a jobId — pre-job-creation stages
  // (fetching / uploading / queued-without-id) are transient and
  // there's nothing meaningful to display in history yet.
  if (!progress.jobId) return;
  const entry: RecentJob = {
    id: progress.jobId,
    filename: progress.filename ?? "video",
    startedAt: Date.now(),
    stage: progress.stage,
    outputUrl: progress.outputUrl,
    savedPercent: progress.savedPercent,
    errorDetail: progress.errorDetail,
  };
  await upsertRecentJob(entry);
}
