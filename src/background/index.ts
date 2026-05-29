import browser, { type Runtime } from "webextension-polyfill";
import { getApiKey, getBaseUrl } from "@/lib/auth";
import { runCompressJob } from "@/lib/runner";
import { listRecentJobs, upsertRecentJob } from "@/lib/recent-jobs";
import { isDisclaimerAccepted } from "@/lib/disclaimer";
import {
  getCapturedVideoForActiveTab,
  startPageVideoSnooper,
} from "@/lib/page-video-snooper";
import { SophonClient } from "@/lib/sophon-client";
import { sanitizeDownloadName } from "@/lib/filename";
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

browser.contextMenus.onClicked.addListener(async (info, tab) => {
  // Thread the originating tab id through so progress can be routed
  // back to its content script for an in-page overlay — context-menu
  // jobs have no popup open to show feedback in.
  const tabId = tab?.id;
  if (info.menuItemId === MENU_ID_LINK && info.linkUrl) {
    void handleCompressRequest({ url: info.linkUrl, tabId });
  } else if (info.menuItemId === MENU_ID_VIDEO && info.srcUrl) {
    void handleCompressRequest({ url: info.srcUrl, tabId });
  }
});

browser.runtime.onMessage.addListener((msg: unknown, sender: Runtime.MessageSender) => {
  // Only act on messages that originate from this extension's own
  // contexts (popup, options, our content scripts). Without
  // externally_connectable set, web pages and other extensions already
  // can't reach this listener — this is defense-in-depth so the
  // billing-key-spending compress path can never be driven by a
  // message we didn't author.
  if (sender.id !== browser.runtime.id) return undefined;
  return handleMessage(msg as ExtensionMessage);
});

async function handleMessage(msg: ExtensionMessage): Promise<unknown> {
  switch (msg.type) {
    case "compress_url":
      void handleCompressRequest({ url: msg.url, filename: msg.filename });
      return { ok: true };

    case "compress_video_element":
      void handleCompressRequest({ url: msg.src, filename: msg.filename, tabId: msg.tabId });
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

async function handleCompressRequest(req: {
  url: string;
  filename?: string;
  tabId?: number;
}): Promise<void> {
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
    await broadcastProgress(progress, req.tabId);
    return;
  }

  try {
    await runCompressJob({
      sourceUrl: req.url,
      filename: req.filename,
      onProgress: async (progress) => {
        await broadcastProgress(progress, req.tabId);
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
    await broadcastProgress(progress, req.tabId);
    await persistProgress(progress);
  }
}

async function broadcastProgress(progress: JobProgress, tabId?: number): Promise<void> {
  // Two delivery targets, both best-effort:
  //   1. runtime.sendMessage → the toolbar popup, if it's open. Rejects
  //      with no receiver when it's closed; that's expected.
  //   2. tabs.sendMessage → the content script on the originating tab,
  //      which renders an in-page progress overlay. This is what gives
  //      right-click ("Compress with SOPHON") users the same visible
  //      feedback the popup shows — without it a context-menu job runs
  //      entirely silently. `tabId` is undefined for popup-initiated
  //      jobs, since the popup already shows its own progress UI.
  try {
    await browser.runtime.sendMessage({ type: "job_progress", progress });
  } catch {
    /* no listener */
  }

  if (tabId != null) {
    try {
      await browser.tabs.sendMessage(tabId, { type: "job_progress", progress });
    } catch {
      /* no content script on this tab (chrome:// page, web store, …) */
    }
  }
}

async function handleRedownload(jobId: string): Promise<{ ok: boolean; error?: string }> {
  // The SW resolves /v1/jobs/{id}/output's 302 with Bearer auth in
  // scope, gets the final B2 presigned URL out of res.url, and hands
  // that (unauthenticated) URL to chrome.downloads. We don't store
  // the presigned URL anywhere — same anti-share-link property as
  // before; the auth-needing API URL is all that lives in
  // chrome.storage.local's recent_jobs entries.
  try {
    const apiKey = await getApiKey();
    if (!apiKey) return { ok: false, error: "no_api_key" };
    const jobs = await listRecentJobs();
    const job = jobs.find((j) => j.id === jobId);
    if (!job) return { ok: false, error: "job_not_found" };

    const baseUrl = await getBaseUrl();
    const client = new SophonClient({ baseUrl, apiKey });
    // resolved is a B2 presigned URL — a bearer credential in the query
    // string. Never log it. (assertB2Host inside resolvedOutputUrl has
    // already validated the host.)
    const resolved = await client.resolvedOutputUrl(jobId);
    await chrome.downloads.download({
      url: resolved,
      filename: sanitizeDownloadName(`sophon-${job.filename}`),
    });
    return { ok: true };
  } catch (err) {
    console.error("[sophon] redownload failed", err);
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
