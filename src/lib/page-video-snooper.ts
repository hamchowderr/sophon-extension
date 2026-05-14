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

// Per-tab we may see both an MP4 fetch and an HLS manifest fetch.
// When both exist, the HLS manifest wins — the captured MP4 in that
// case is usually a CMAF/fMP4 initialization segment (header only,
// useless on its own; the real video data lives in the .m4s segments
// the manifest enumerates). When only an MP4 is captured, that's a
// classic standalone-MP4 case and we use it directly.
type CapturedVideo = {
  mp4Url?: string;
  hlsUrl?: string;
  capturedAt: number;
};

const captures = new Map<number, CapturedVideo>();

const MP4_EXT_RE = /\.(mp4|m4v|webm|mov)(\?|$)/i;
const HLS_EXT_RE = /\.m3u8(\?|$)/i;

let started = false;

export function startPageVideoSnooper(): void {
  if (started) return;
  started = true;

  browser.webRequest.onBeforeRequest.addListener(
    (details) => {
      if (details.method !== "GET") return;
      if (details.tabId < 0) return; // -1 = system request, not a tab
      const isMp4 = MP4_EXT_RE.test(details.url);
      const isHls = HLS_EXT_RE.test(details.url);
      if (!isMp4 && !isHls) return;
      const existing = captures.get(details.tabId) ?? { capturedAt: Date.now() };
      if (isHls) existing.hlsUrl = details.url;
      if (isMp4) existing.mp4Url = details.url;
      existing.capturedAt = Date.now();
      captures.set(details.tabId, existing);
      console.info(
        "[sophon] captured",
        isHls ? "hls" : "mp4",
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

/**
 * Resolved capture for the popup: HLS manifest URL when present,
 * otherwise the MP4. The popup doesn't need to know about the union;
 * the runner branches on whether the URL is .m3u8 or not.
 */
export function getCapturedVideoForActiveTab(): Promise<{
  url: string;
  kind: "mp4" | "hls";
  capturedAt: number;
} | null> {
  return browser.tabs
    .query({ active: true, currentWindow: true })
    .then((tabs) => {
      const tabId = tabs[0]?.id;
      if (tabId == null) return null;
      const captured = captures.get(tabId);
      if (!captured) return null;
      if (captured.hlsUrl) {
        return { url: captured.hlsUrl, kind: "hls" as const, capturedAt: captured.capturedAt };
      }
      if (captured.mp4Url) {
        return { url: captured.mp4Url, kind: "mp4" as const, capturedAt: captured.capturedAt };
      }
      return null;
    })
    .catch(() => null);
}
