import browser from "webextension-polyfill";

// Captures the URL of the most recent direct-video-file request a tab
// makes, so the popup can offer "compress this video" against pages
// where the player loads an .mp4 over the wire (Twitter/X, IG, news
// site embeds, etc.) — without requiring the user to find and paste
// the URL by hand.
//
// We filter via webRequest.onBeforeRequest at types: ["media"] which
// is the request type the browser tags <video>/<audio>-element fetches
// with, plus a file-extension check to skip HLS .ts segment noise.
// Pure MP4-like URLs only — that pattern hits the bulk of Twitter and
// IG short-form video URLs even when the player is using HLS, because
// modern HLS players still fall back to direct-MP4 variants for
// progressive playback.
//
// HLS-only sources (.m3u8 master + .m4s segments, mostly the long-form
// Twitter videos over ~2min) need a different capture path + ffmpeg
// remux; see plan.md phase 2b. Not in this commit.

type CapturedVideo = {
  url: string;
  capturedAt: number;
};

const captures = new Map<number, CapturedVideo>();

// File-extension allowlist — covers the formats sophon-api will probe
// and accept. Extends easily; the runner's fetch() doesn't care what
// the URL ends in, this is only here to skip HLS-segment chatter.
const VIDEO_EXT_RE = /\.(mp4|m4v|webm|mov)(\?|$)/i;

let started = false;

export function startPageVideoSnooper(): void {
  if (started) return;
  started = true;

  browser.webRequest.onBeforeRequest.addListener(
    (details) => {
      if (details.method !== "GET") return;
      if (details.tabId < 0) return; // -1 = system request, not a tab
      if (!VIDEO_EXT_RE.test(details.url)) return;
      captures.set(details.tabId, { url: details.url, capturedAt: Date.now() });
    },
    { urls: ["<all_urls>"], types: ["media"] },
  );

  // Evict on tab close + on full navigation. We deliberately don't
  // evict on history.pushState (`changeInfo.url` only fires on real
  // navigation) so SPAs like Twitter keep their captured URL across
  // route changes within the same tab.
  browser.tabs.onRemoved.addListener((tabId) => {
    captures.delete(tabId);
  });
  browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (changeInfo.url) captures.delete(tabId);
  });
}

export function getCapturedVideoForActiveTab(): Promise<CapturedVideo | null> {
  return browser.tabs
    .query({ active: true, currentWindow: true })
    .then((tabs) => {
      const tabId = tabs[0]?.id;
      if (tabId == null) return null;
      return captures.get(tabId) ?? null;
    })
    .catch(() => null);
}
