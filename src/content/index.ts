import type { DiscoveredVideo, ExtensionMessage, JobProgress } from "@/shared/messages";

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

chrome.runtime.onMessage.addListener((msg: unknown, sender, sendResponse) => {
  // Only respond to messages from our own background SW / extension
  // pages. A message whose sender.id isn't this extension shouldn't be
  // able to make the content script enumerate the page's videos or
  // render our overlay.
  if (sender.id !== chrome.runtime.id) return false;
  const m = msg as ExtensionMessage;
  if (m?.type === "discover_videos") {
    sendResponse(discoverVideos());
    return false;
  }
  if (m?.type === "job_progress") {
    // Right-click → "Compress with SOPHON" jobs run in the background
    // service worker with no popup open. The SW forwards every
    // JobProgress here so we can render an in-page overlay — otherwise
    // a context-menu job gives the user zero visible feedback.
    renderProgressToast(m.progress);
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

// ── In-page progress overlay ────────────────────────────────────────
//
// A small toast pinned bottom-right of the viewport, rendered into a
// Shadow DOM host so page CSS can't leak in (and our styles can't leak
// out). It mirrors the toolbar popup's progress UI for users who kick
// off a job from the right-click context menu.

const TOAST_HOST_ID = "sophon-progress-toast";

type ToastEls = {
  host: HTMLElement;
  card: HTMLElement;
  filename: HTMLElement;
  label: HTMLElement;
  percent: HTMLElement;
  fill: HTMLElement;
  error: HTMLElement;
};

let toastEls: ToastEls | null = null;
let dismissTimer: ReturnType<typeof setTimeout> | undefined;

const TOAST_CSS = `
:host { all: initial; }
.card {
  position: fixed;
  bottom: 20px;
  right: 20px;
  width: 300px;
  max-width: calc(100vw - 40px);
  box-sizing: border-box;
  padding: 14px 16px;
  background: #1b1b18;
  color: #f4f1ea;
  border-radius: 10px;
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.38);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
  font-size: 13px;
  line-height: 1.4;
  opacity: 0;
  transform: translateY(12px);
  transition: opacity 0.22s ease, transform 0.22s ease;
}
.card.visible { opacity: 1; transform: translateY(0); }
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}
.brand-icon {
  display: block;
  width: 28px;
  height: 14px;
  fill: #f4f1ea;
}
.close {
  all: unset;
  cursor: pointer;
  color: #b8b3a8;
  font-size: 17px;
  line-height: 1;
  padding: 0 2px;
}
.close:hover { color: #f4f1ea; }
.filename {
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin-bottom: 8px;
}
.stage {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
  color: #d8d3c8;
}
.bar {
  height: 4px;
  border-radius: 2px;
  background: rgba(255, 255, 255, 0.12);
  overflow: hidden;
}
.fill {
  height: 100%;
  width: 0%;
  margin-left: 0;
  background: #f4f1ea;
  border-radius: 2px;
  transition: width 0.3s ease;
}
.card.indeterminate .fill {
  width: 35%;
  animation: sophon-indeterminate 1.1s ease-in-out infinite;
}
@keyframes sophon-indeterminate {
  0% { margin-left: -35%; }
  100% { margin-left: 100%; }
}
.card[data-stage="completed"] .fill { background: #5cb07e; }
.card[data-stage="failed"] .fill { background: #d47070; }
.error {
  display: none;
  margin-top: 8px;
  color: #e89b9b;
  font-size: 12px;
  word-break: break-word;
  max-height: 80px;
  overflow: auto;
}
`;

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
      return "Done";
    case "failed":
      return "Failed";
  }
}

// The SOPHON brand mark — the four-square checker from the official
// logo lockup (viewBox 0 0 24 12), rendered as inline SVG. Inline
// keeps it themeable via `fill` and avoids a web_accessible_resources
// entry for the icon PNGs. Built with createElementNS rather than an
// innerHTML string so it survives sites that enforce Trusted Types.
function buildBrandIcon(): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", "brand-icon");
  svg.setAttribute("viewBox", "0 0 24 12");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "SOPHON");
  for (const [x, y] of [
    [0, 0],
    [6, 6],
    [12, 0],
    [18, 6],
  ] as const) {
    const rect = document.createElementNS(ns, "rect");
    rect.setAttribute("x", String(x));
    rect.setAttribute("y", String(y));
    rect.setAttribute("width", "6");
    rect.setAttribute("height", "6");
    svg.appendChild(rect);
  }
  return svg;
}

function ensureToast(): ToastEls {
  if (toastEls && document.documentElement.contains(toastEls.host)) {
    return toastEls;
  }

  const host = document.createElement("div");
  host.id = TOAST_HOST_ID;
  const root = host.attachShadow({ mode: "open" });

  const style = document.createElement("style");
  style.textContent = TOAST_CSS;
  root.appendChild(style);

  // Built with createElement (not innerHTML) so it survives sites that
  // enforce Trusted Types — assigning innerHTML there throws.
  const card = document.createElement("div");
  card.className = "card";
  card.setAttribute("role", "status");
  card.setAttribute("aria-live", "polite");

  const head = document.createElement("div");
  head.className = "head";
  const close = document.createElement("button");
  close.className = "close";
  close.setAttribute("aria-label", "Dismiss");
  close.textContent = "×";
  close.addEventListener("click", () => dismissToast());
  head.append(buildBrandIcon(), close);

  const filename = document.createElement("div");
  filename.className = "filename";

  const stage = document.createElement("div");
  stage.className = "stage";
  const label = document.createElement("span");
  label.className = "label";
  const percent = document.createElement("span");
  percent.className = "percent";
  stage.append(label, percent);

  const bar = document.createElement("div");
  bar.className = "bar";
  const fill = document.createElement("div");
  fill.className = "fill";
  bar.appendChild(fill);

  const error = document.createElement("div");
  error.className = "error";

  card.append(head, filename, stage, bar, error);
  root.appendChild(card);
  document.documentElement.appendChild(host);

  // Trigger the entry transition once the node is in the tree.
  requestAnimationFrame(() => card.classList.add("visible"));

  toastEls = { host, card, filename, label, percent, fill, error };
  return toastEls;
}

function renderProgressToast(p: JobProgress): void {
  const els = ensureToast();
  const terminal = p.stage === "completed" || p.stage === "failed";
  // Several stages report 0% while genuinely working (queued, the
  // first moments of fetching). Show a sweeping bar instead of a stuck
  // empty one.
  const indeterminate = !terminal && p.percent <= 0;

  els.card.dataset.stage = p.stage;
  els.card.classList.toggle("indeterminate", indeterminate);

  els.filename.textContent = p.filename ?? "video";

  if (p.stage === "completed") {
    els.label.textContent =
      p.savedPercent != null ? `Done · saved ${Math.round(p.savedPercent)}%` : "Done";
  } else {
    els.label.textContent = stageLabel(p.stage);
  }

  const clamped = Math.min(100, Math.max(0, Math.round(p.percent)));
  els.percent.textContent = terminal || indeterminate ? "" : `${clamped}%`;
  // Leave width to CSS while indeterminate (the keyframes drive it).
  els.fill.style.width = indeterminate ? "" : `${terminal ? 100 : clamped}%`;

  if (p.stage === "failed") {
    els.error.textContent = p.errorDetail ?? "Compression failed.";
    els.error.style.display = "block";
  } else {
    els.error.textContent = "";
    els.error.style.display = "none";
  }

  // Re-arm auto-dismiss on every update so a long-running job keeps
  // the toast pinned; only terminal states schedule a teardown.
  if (dismissTimer) clearTimeout(dismissTimer);
  if (p.stage === "completed") {
    dismissTimer = setTimeout(dismissToast, 6000);
  } else if (p.stage === "failed") {
    dismissTimer = setTimeout(dismissToast, 12000);
  }
}

function dismissToast(): void {
  if (dismissTimer) {
    clearTimeout(dismissTimer);
    dismissTimer = undefined;
  }
  const els = toastEls;
  if (!els) return;
  toastEls = null;
  els.card.classList.remove("visible");
  // Let the exit transition play before removing the host.
  setTimeout(() => els.host.remove(), 250);
}
