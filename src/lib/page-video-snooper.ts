import browser from "webextension-polyfill";

// Captures the URL of the most recent direct-video-file request a tab
// makes, so the popup can offer "compress this video" against pages
// where the player loads an .mp4 over the wire (Twitter/X, IG, news
// site embeds, etc.) — without requiring the user to find and paste
// the URL by hand.
//
// Filter strategy:
//   - URL extension allowlist (.mp4 / .m4v / .webm / .mov) does the
//     real work of discriminating video traffic from everything else.
//     HLS .ts/.m4s segments are deliberately excluded.
//   - types: ["media", "xmlhttprequest"] — covers two ways players
//     fetch the bytes:
//       * "media": native <video src="https://.../foo.mp4"> loads
//       * "xmlhttprequest": MSE-based players (the modern norm —
//         Twitter/X, IG, YouTube-style) that fetch() into a
//         MediaSource. Their video element has a blob: src that
//         we can't read; the underlying fetch IS visible via
//         webRequest with type "xmlhttprequest".
//     Twitter/X falls into the second bucket — the previous filter
//     of `["media"]` missed every tweet video. Both types are
//     observe-only, no perf impact beyond the per-request URL test.
//
// HLS-only sources (.m3u8 master + .m4s segments, mostly the long-form
// Twitter videos over ~2min) need a different capture path + ffmpeg
// remux; see plan.md phase 2b. Not in this commit.

type CapturedVideo = {
  url: string;
  capturedAt: number;
};

const captures = new Map<number, CapturedVideo>();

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
      // SW devtools console — uncomment-free diagnostic so the user can
      // verify capture is firing. Filter the SW console by "[sophon]"
      // to see only ours.
      console.info(
        "[sophon] captured page video",
        details.tabId,
        details.type,
        details.url,
      );
    },
    { urls: ["<all_urls>"], types: ["media", "xmlhttprequest"] },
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
