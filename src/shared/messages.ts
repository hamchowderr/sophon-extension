// Inter-context messages exchanged via runtime.sendMessage between the
// popup, options page, content script, and background service worker.
// Keep the discriminator field literal — narrowing on `type` is the
// only way the TS compiler can distinguish them.

export type ExtensionMessage =
  | { type: "compress_url"; url: string; filename?: string }
  | { type: "compress_video_element"; tabId: number; src: string; filename?: string }
  | { type: "get_job_status"; jobId: string }
  | { type: "list_recent_jobs" }
  | { type: "set_api_key"; apiKey: string }
  | { type: "get_api_key" }
  | { type: "discover_videos"; tabId: number };

export type JobSnapshot = {
  id: string;
  status: "queued" | "encoding" | "muxing" | "uploading_output" | "completed" | "failed" | "canceled";
  progressPct: number;
  outputUrl?: string;
  savedPercent?: number;
  errorDetail?: string;
};

export type DiscoveredVideo = {
  src: string;
  durationSeconds?: number;
  width?: number;
  height?: number;
  isBlobSrc: boolean;
};
