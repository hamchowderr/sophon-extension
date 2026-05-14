import type { DiscoveredVideo, ExtensionMessage } from "@/shared/messages";

// Runs on every page (matches: <all_urls>).
//
// Content scripts in MV3 cannot be ES modules — Chrome ignores the
// `type: "module"` hint on `content_scripts` entries and loads them
// as classic scripts. Anything that produces an `import` at the top
// of content.js throws "cannot use import statement outside a module"
// at parse time. So this file uses `chrome.runtime.*` directly
// (Firefox exposes `chrome.*` as an alias for content-script compat)
// and never imports webextension-polyfill — that pattern stays in the
// background SW + popup/options which DO load as modules.
//
// Type-only imports from `@/shared/messages` are erased by the TS
// compiler and don't make it into the emitted JS, so they're safe.

chrome.runtime.onMessage.addListener((msg: unknown, _sender, sendResponse) => {
  const m = msg as ExtensionMessage;
  if (m?.type === "discover_videos") {
    sendResponse(discoverVideos());
    return false;
  }
  return false;
});

function discoverVideos(): DiscoveredVideo[] {
  const videos: DiscoveredVideo[] = [];
  for (const el of document.querySelectorAll("video")) {
    const src = el.currentSrc || el.src || el.querySelector("source")?.src || "";
    if (!src) continue;
    videos.push({
      src,
      durationSeconds: Number.isFinite(el.duration) ? el.duration : undefined,
      width: el.videoWidth || undefined,
      height: el.videoHeight || undefined,
      isBlobSrc: src.startsWith("blob:"),
    });
  }
  return videos;
}
