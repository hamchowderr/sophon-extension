import { getApiKey, getBaseUrl } from "./auth";
import { SophonClient } from "./sophon-client";
import { fetchAndParseHlsManifest, fetchHlsPlaylistAsBlob } from "./hls";
import { sanitizeDownloadName } from "./filename";
import { assertFetchableUrl } from "./url-guard";
import type { Job } from "./types";
import type { JobProgress, JobStage } from "@/shared/messages";

// Phase-1 orchestration of a single compression run:
// fetch source bytes → create upload session → chunked PUT parts →
// complete → POST /v1/jobs → poll status → trigger download.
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

  const sourceFilename = opts.filename ?? deriveFilenameFromUrl(opts.sourceUrl) ?? "video.mp4";
  const isHls = /\.m3u8(\?|$)/i.test(opts.sourceUrl);
  // The encoded artifact is always an MP4 (sophon-auto's output
  // container today). Use that for everything user-facing — the popup
  // recent-jobs label, the auto-download filename, the redownload
  // filename. Storing `CyeVyCigVRba550s.m3u8` from an HLS source
  // would make the download fail silently because Chrome routes .m3u8
  // downloads to its playlist handler, not the disk.
  const filename = ensureMp4Extension(sourceFilename);

  // Refuse to fetch internal / loopback / metadata targets even though
  // this is a user-initiated fetch (the user could have been steered to
  // an internal URL). HLS segment URLs are guarded inside hls.ts.
  assertFetchableUrl(opts.sourceUrl);

  await opts.onProgress({ stage: "fetching", percent: 0, filename });

  let blob: Blob;
  if (isHls) {
    // HLS path: walk the manifest, fetch init + every segment, and
    // concatenate into one fMP4 (or MPEG-TS) Blob. The result is a
    // byte-for-byte valid container — no ffmpeg.wasm needed.
    const playlist = await fetchAndParseHlsManifest(opts.sourceUrl);
    console.info(
      "[sophon] hls playlist",
      playlist.segmentUrls.length,
      "segments,",
      playlist.containerHint,
      playlist.initUrl ? "(with init)" : "(no init)",
    );
    blob = await fetchHlsPlaylistAsBlob(playlist, (done, total) => {
      const percent = total > 0 ? Math.round((done / total) * 100) : 0;
      void opts.onProgress({ stage: "fetching", percent, filename });
    });
    console.info("[sophon] hls blob assembled", blob.size, blob.type);
  } else {
    // Direct-MP4 path with defensive sniffing. Twitter/X and IG often
    // serve their video CDNs gated on Referer / cookies / signed-URL
    // freshness; when one of those is wrong the response is a small
    // HTML or JSON error page that the runner would otherwise blindly
    // upload, and sophon-api's ffprobe stage 422s with `source_invalid`.
    const res = await fetch(opts.sourceUrl);
    console.info(
      "[sophon] source fetch",
      res.status,
      res.headers.get("content-type"),
      res.headers.get("content-length"),
      res.headers.get("content-disposition"),
    );
    if (!res.ok) {
      throw new Error(`fetch_failed_${res.status}: ${res.statusText}`);
    }
    blob = await res.blob();
    console.info("[sophon] source blob", blob.size, blob.type);

    if (blob.size < 1024) {
      const text = await blob.text().catch(() => "(non-text)");
      throw new Error(
        `source_too_small (${blob.size}B). First 200 chars: ${text.slice(0, 200)}`,
      );
    }
    const head = new Uint8Array(await blob.slice(0, 32).arrayBuffer());
    const isFtyp =
      head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70;
    const isWebm =
      head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3;
    const isMpegTs = head[0] === 0x47;
    if (!isFtyp && !isWebm && !isMpegTs) {
      const hex = Array.from(head)
        .map((b) => b.toString(16).padStart(2, "0"))
        .join(" ");
      throw new Error(
        `source_not_video: got ${blob.size}B of ${blob.type || "unknown"}; first 32 bytes: ${hex}`,
      );
    }
  }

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
    await client.uploadPart(session.id, i, chunk);
    const percent = Math.round(((i + 1) / totalChunks) * 100);
    await opts.onProgress({ stage: "uploading", percent, filename });
  }

  await client.completeUpload(session.id);
  await opts.onProgress({ stage: "queued", percent: 0, filename });

  const { id: jobId } = await client.createJob({
    uploadId: session.id,
    profile: "sophon-auto",
    fileName: filename,
  });

  // Poll loop. 2s fixed cadence — generous on the API, snappy enough
  // for the UI. The SW stays alive between iterations because the
  // setTimeout/await chain keeps the parent promise pending.
  let lastPercent = 0;
  while (true) {
    const job = await client.getJob(jobId);
    const stage = mapStatusToStage(job.status);
    lastPercent = displayPercent(stage, job.progress, lastPercent);
    await opts.onProgress({
      stage,
      percent: lastPercent,
      jobId,
      filename,
      savedPercent: job.saved_percent ?? undefined,
    });

    if (job.status === "completed") {
      await opts.onProgress({
        stage: "downloading",
        percent: 100,
        jobId,
        filename,
        savedPercent: job.saved_percent ?? undefined,
      });

      // Resolve the 302 from /v1/jobs/{id}/output to a B2 presigned URL
      // here in the SW (where fetch's Authorization header works
      // normally), then hand the unauthenticated presigned URL to
      // chrome.downloads. See sophon-client.ts for why MV3's
      // chrome.downloads `headers` option doesn't carry auth through
      // the redirect reliably.
      // resolved is a B2 presigned URL (a bearer credential in the query
      // string) and its host is validated by assertB2Host — don't log it.
      const resolved = await client.resolvedOutputUrl(jobId);
      await chrome.downloads.download({
        url: resolved,
        filename: sanitizeDownloadName(`sophon-${filename}`),
      });

      await opts.onProgress({
        stage: "completed",
        percent: 100,
        jobId,
        filename,
        outputUrl: client.outputDownloadUrl(jobId),
        savedPercent: job.saved_percent ?? undefined,
      });
      return;
    }

    if (job.status === "failed" || job.status === "canceled") {
      throw new Error(`job_${job.status}: ${job.error ?? "unknown"}`);
    }

    await sleep(2000);
  }
}

function mapStatusToStage(s: string): JobStage {
  switch (s) {
    case "queued":
    case "uploaded":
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
    case "failed":
    case "canceled":
      return "failed";
    default:
      // Unknown but non-terminal status while we're still polling.
      // Treat it as "still encoding" rather than the old default of
      // "failed", which would make the UI give up mid-job. The loop's
      // own `job.status` checks remain the authority on real failure.
      return "encoding";
  }
}

// The API exposes two progress numbers: `percent` (overall pipeline)
// and `phase_percent` (progress within the current phase). A single
// progress bar reads best off the *phase* number during the encode —
// that's the long phase users actually watch climb — and pins to 100
// once the encode is done and the job is only muxing / persisting the
// output. Clamped against the previous value so the bar never jumps
// backward when the phase counter resets at a phase boundary.
function displayPercent(
  stage: JobStage,
  progress: Job["progress"],
  previous: number,
): number {
  let raw: number;
  switch (stage) {
    case "encoding":
      raw = progress?.phase_percent ?? progress?.percent ?? 0;
      break;
    case "muxing":
    case "finalizing":
      raw = 100;
      break;
    default:
      // queued / probing — nothing granular to show yet.
      raw = progress?.percent ?? 0;
  }
  return Math.min(100, Math.max(0, Math.round(raw), previous));
}

function ensureMp4Extension(name: string): string {
  // Strip the existing extension if any, then append .mp4. Works for
  // .m3u8 (HLS), .mov / .webm / .mkv (containers we re-mux), and
  // already-.mp4 names (idempotent — we just rewrite the same suffix).
  const stem = name.replace(/\.[^./]+$/, "");
  return `${stem}.mp4`;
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
