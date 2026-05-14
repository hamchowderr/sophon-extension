import browser from "webextension-polyfill";
import type { DiscoveredVideo, ExtensionMessage } from "@/shared/messages";

// Runs on every page (matches: <all_urls>). Job: enumerate <video>
// elements when the popup asks, and forward their src + dimensions.
//
// Blob srcs (Media Source Extensions — used by Twitter, IG, YouTube)
// are flagged: phase-1 fetch() can't read them. Phase 2/3 adapters
// will catch the underlying manifest URL via webRequest in the SW.

browser.runtime.onMessage.addListener((msg: unknown) => {
  return handleMessage(msg as ExtensionMessage);
});

function handleMessage(msg: ExtensionMessage): unknown {
  if (msg.type === "discover_videos") {
    return discoverVideos();
  }
  return undefined;
}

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
