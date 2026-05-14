import browser from "webextension-polyfill";
import type { ExtensionMessage } from "@/shared/messages";

// MV3 service worker. Gets killed after ~30s idle. Anything stateful
// must come from chrome.storage or be re-derived; anything long-running
// (uploads, polling) needs an alarm or a tab-bound context to stay
// alive. The current scaffold is stateless — phase 1 will wire those
// concerns in.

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
  if (info.menuItemId === MENU_ID_LINK && info.linkUrl) {
    await handleCompressRequest({ url: info.linkUrl, tabId: tab?.id });
  } else if (info.menuItemId === MENU_ID_VIDEO && info.srcUrl) {
    await handleCompressRequest({ url: info.srcUrl, tabId: tab?.id });
  }
});

browser.runtime.onMessage.addListener((msg: unknown) => {
  // Avoid `async (msg, sender, sendResponse)` — Chrome's MV3 quirk:
  // returning a promise keeps the message channel open, but
  // returning `true` after wiring `sendResponse` is brittle.
  // Express the handler as a promise the polyfill resolves cleanly.
  return handleMessage(msg as ExtensionMessage);
});

async function handleMessage(msg: ExtensionMessage): Promise<unknown> {
  switch (msg.type) {
    case "compress_url":
      await handleCompressRequest({ url: msg.url });
      return { ok: true };

    case "compress_video_element":
      await handleCompressRequest({ url: msg.src, tabId: msg.tabId });
      return { ok: true };

    case "get_api_key":
    case "set_api_key":
    case "get_job_status":
    case "list_recent_jobs":
    case "discover_videos":
      // TODO(phase-1): implement against SophonClient + content script bridge.
      return { ok: false, error: "not_implemented" };
  }
}

async function handleCompressRequest(req: { url: string; tabId?: number }): Promise<void> {
  // TODO(phase-1):
  //   1. Resolve URL → bytes (extension-side fetch).
  //   2. Create upload session via SophonClient.
  //   3. PUT chunks with progress events back to the popup.
  //   4. Create job, profile=sophon-auto.
  //   5. Poll status, on completed → chrome.downloads.download().
  //
  // For the scaffold we just log so the menu hook is verifiable.
  console.info("[sophon] compress requested", req);
}
