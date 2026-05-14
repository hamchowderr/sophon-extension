import { getApiKey, getBaseUrl } from "./auth";
import { SophonClient } from "./sophon-client";
import type { JobProgress, JobStage } from "@/shared/messages";

// Phase-1 orchestration of a single compression run:
// fetch source bytes → create upload session → chunked PUT →
// finalize → POST /v1/jobs → poll status → trigger download.
//
// Runs entirely inside the service worker (or any other extension
// context that imports it). Every awaited step keeps the SW alive
// per MV3's "active fetch/promise" rule; a fully serial chain like
// this should comfortably finish before the 30s idle timer fires.
//
// `onProgress` is invoked synchronously from the runner — the caller
// is responsible for broadcasting / persisting it.

export type RunCompressOptions = {
  sourceUrl: string;
  filename?: string;
  onProgress: (p: JobProgress) => void | Promise<void>;
};

export async function runCompressJob(opts: RunCompressOptions): Promise<void> {
  const apiKey = await getApiKey();
  if (!apiKey) throw new Error("no_api_key");
  const baseUrl = await getBaseUrl();
  const client = new SophonClient({ baseUrl, apiKey });

  const filename = opts.filename ?? deriveFilenameFromUrl(opts.sourceUrl) ?? "video.mp4";

  await opts.onProgress({ stage: "fetching", percent: 0, filename });

  const res = await fetch(opts.sourceUrl);
  if (!res.ok) {
    throw new Error(`fetch_failed_${res.status}: ${res.statusText}`);
  }
  const blob = await res.blob();
  const mimeType = blob.type || guessMime(filename);

  const session = await client.createUploadSession({
    fileName: filename,
    fileSize: blob.size,
    mimeType,
  });

  const totalChunks = Math.max(1, session.total_chunks);
  for (let i = 0; i < totalChunks; i++) {
    const start = i * session.chunk_size;
    const end = Math.min(start + session.chunk_size, blob.size);
    const chunk = blob.slice(start, end);
    await client.uploadChunk(session.upload_id, i, chunk);
    const percent = Math.round(((i + 1) / totalChunks) * 100);
    await opts.onProgress({ stage: "uploading", percent, filename });
  }

  await client.finalizeUpload(session.upload_id);
  await opts.onProgress({ stage: "queued", percent: 0, filename });

  const { id: jobId } = await client.createJob({
    uploadId: session.upload_id,
    profile: "sophon-auto",
  });

  // Poll loop. 2s fixed cadence — generous on the API, snappy enough
  // for the UI. The SW stays alive between iterations because the
  // setTimeout/await chain keeps the parent promise pending.
  while (true) {
    const job = await client.getJob(jobId);
    const stage = mapStatusToStage(job.status);
    await opts.onProgress({
      stage,
      percent: job.progress_pct,
      jobId,
      filename,
      outputUrl: job.output.url ?? undefined,
      savedPercent: job.saved_percent ?? undefined,
    });

    if (job.status === "completed") {
      if (!job.output.url) throw new Error("completed_without_output_url");
      await opts.onProgress({
        stage: "downloading",
        percent: 100,
        jobId,
        filename,
        outputUrl: job.output.url,
        savedPercent: job.saved_percent ?? undefined,
      });

      // chrome.downloads is the same API name on Firefox via the polyfill;
      // both surface the same Promise shape we need here.
      await chrome.downloads.download({
        url: job.output.url,
        filename: `sophon-${filename}`,
      });

      await opts.onProgress({
        stage: "completed",
        percent: 100,
        jobId,
        filename,
        outputUrl: job.output.url,
        savedPercent: job.saved_percent ?? undefined,
      });
      return;
    }

    if (job.status === "failed" || job.status === "canceled") {
      throw new Error(`job_${job.status}: ${job.error?.detail ?? "unknown"}`);
    }

    await sleep(2000);
  }
}

function mapStatusToStage(s: string): JobStage {
  switch (s) {
    case "queued":
    case "probing":
      return "queued";
    case "encoding":
      return "encoding";
    case "muxing":
      return "muxing";
    case "uploading_output":
      return "finalizing";
    case "completed":
      return "completed";
    default:
      return "failed";
  }
}

function deriveFilenameFromUrl(url: string): string | undefined {
  try {
    const u = new URL(url);
    const last = u.pathname.split("/").filter(Boolean).pop();
    return last && last.includes(".") ? decodeURIComponent(last) : undefined;
  } catch {
    return undefined;
  }
}

function guessMime(filename: string): string {
  const ext = filename.toLowerCase().split(".").pop();
  switch (ext) {
    case "mp4":
    case "m4v":
      return "video/mp4";
    case "mov":
      return "video/quicktime";
    case "mkv":
      return "video/x-matroska";
    case "webm":
      return "video/webm";
    default:
      return "application/octet-stream";
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
