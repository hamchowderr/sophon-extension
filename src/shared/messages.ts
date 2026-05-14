// Inter-context messages exchanged via runtime.sendMessage between the
// popup, options page, content script, and background service worker.
// Keep the discriminator field literal — narrowing on `type` is the
// only way the TS compiler can distinguish them.

export type ExtensionMessage =
  | { type: "compress_url"; url: string; filename?: string }
  | { type: "compress_video_element"; tabId: number; src: string; filename?: string }
  | { type: "list_recent_jobs" }
  | { type: "redownload_job"; jobId: string }
  | { type: "discover_videos"; tabId: number }
  | { type: "get_active_page_video" }
  // SW → popup broadcasts. The popup listens via runtime.onMessage and
  // discards anything it doesn't care about.
  | { type: "job_progress"; progress: JobProgress };

export type CapturedPageVideo = {
  url: string;
  kind: "mp4" | "hls";
  capturedAt: number;
};

export type JobStage =
  | "fetching"
  | "uploading"
  | "queued"
  | "encoding"
  | "muxing"
  | "finalizing"
  | "downloading"
  | "completed"
  | "failed";

export type JobProgress = {
  stage: JobStage;
  percent: number;
  jobId?: string;
  filename?: string;
  outputUrl?: string;
  savedPercent?: number;
  errorDetail?: string;
};

export type RecentJob = {
  id: string;
  filename: string;
  startedAt: number;
  stage: JobStage;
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
