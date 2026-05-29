import type { Job, SophonApiConfig, UploadSession } from "./types";

// Thin sophon-api client. Phase-1 surface only: create upload session,
// PUT parts, complete, create job, poll status. Mirrors the contract
// in api/src/routes/uploads.rs and api/src/routes/jobs.rs.
//
// Two endpoints require an Idempotency-Key header (POST /v1/uploads and
// POST /v1/uploads/{id}/complete) — the extension generates a fresh
// UUID per call. The keys are random per attempt, so a network-level
// retry that happens to land twice with the same key gets the cached
// 2xx response instead of a duplicate side effect.

// Output downloads must resolve to Backblaze B2 and nowhere else. B2
// serves presigned URLs from the bucket host (f00X.backblazeb2.com) and
// the S3-compatible endpoint (s3.*.backblazeb2.com), so allow the apex
// and any subdomain of backblazeb2.com over https only.
function assertB2Host(rawUrl: string): void {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error(`output_redirect_unparseable: ${rawUrl}`);
  }
  const host = url.hostname.toLowerCase();
  const isB2 = host === "backblazeb2.com" || host.endsWith(".backblazeb2.com");
  if (url.protocol !== "https:" || !isB2) {
    throw new Error(`output_redirect_not_allowlisted: ${url.protocol}//${host}`);
  }
}

function uuidv4(): string {
  // crypto.randomUUID is available in extension SW + popup contexts.
  // Fall back to a Math-based shim for ancient browsers we never
  // actually support (Chrome 92+/FF 95+).
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export class SophonClient {
  constructor(private readonly config: SophonApiConfig) {}

  private authHeaders(): Record<string, string> {
    return { Authorization: `Bearer ${this.config.apiKey}` };
  }

  async createUploadSession(opts: {
    fileName: string;
    fileSize: number;
    mimeType: string;
  }): Promise<UploadSession> {
    const res = await fetch(`${this.config.baseUrl}/v1/uploads`, {
      method: "POST",
      headers: {
        ...this.authHeaders(),
        "Content-Type": "application/json",
        "Idempotency-Key": uuidv4(),
      },
      body: JSON.stringify({
        file_name: opts.fileName,
        file_size: opts.fileSize,
        mime_type: opts.mimeType,
      }),
    });
    if (!res.ok) {
      throw new Error(`createUploadSession failed: ${res.status} ${await res.text()}`);
    }
    return (await res.json()) as UploadSession;
  }

  async uploadPart(uploadId: string, partNumber: number, blob: Blob): Promise<void> {
    // partNumber is 0-indexed, matching the API's
    //   `if part_number >= total_chunks` validation.
    const res = await fetch(
      `${this.config.baseUrl}/v1/uploads/${uploadId}/parts/${partNumber}`,
      {
        method: "PUT",
        headers: {
          ...this.authHeaders(),
          "Content-Type": "application/octet-stream",
        },
        body: blob,
      },
    );
    if (!res.ok) {
      throw new Error(`uploadPart(${partNumber}) failed: ${res.status} ${await res.text()}`);
    }
  }

  async completeUpload(uploadId: string): Promise<void> {
    const res = await fetch(`${this.config.baseUrl}/v1/uploads/${uploadId}/complete`, {
      method: "POST",
      headers: {
        ...this.authHeaders(),
        "Idempotency-Key": uuidv4(),
      },
    });
    if (!res.ok) {
      throw new Error(`completeUpload failed: ${res.status} ${await res.text()}`);
    }
  }

  async createJob(opts: {
    uploadId: string;
    profile?: string;
    /**
     * Original source filename. Forwarded into the job's `source_ref`
     * JSONB so the SOPHON admin console (jobs.tsx `sourceName()`)
     * can display the filename in the SOURCE column. Without this,
     * extension-originated jobs show a blank SOURCE because the
     * upload session's file_name doesn't propagate into source_ref
     * server-side. Matches what the webapp upload path already sends.
     */
    fileName?: string;
  }): Promise<{ id: string }> {
    const res = await fetch(`${this.config.baseUrl}/v1/jobs`, {
      method: "POST",
      headers: {
        ...this.authHeaders(),
        "Content-Type": "application/json",
        "Idempotency-Key": uuidv4(),
      },
      body: JSON.stringify({
        source: {
          type: "upload",
          upload_id: opts.uploadId,
          ...(opts.fileName ? { file_name: opts.fileName } : {}),
        },
        profile: opts.profile ?? "sophon-auto",
      }),
    });
    if (!res.ok) {
      throw new Error(`createJob failed: ${res.status} ${await res.text()}`);
    }
    return (await res.json()) as { id: string };
  }

  async getJob(jobId: string): Promise<Job> {
    const res = await fetch(`${this.config.baseUrl}/v1/jobs/${jobId}`, {
      headers: this.authHeaders(),
    });
    if (!res.ok) {
      throw new Error(`getJob failed: ${res.status} ${await res.text()}`);
    }
    return (await res.json()) as Job;
  }

  /**
   * URL the browser should hit to download the encoded output. The
   * server redirects to a short-lived B2 presigned URL.
   */
  outputDownloadUrl(jobId: string): string {
    return `${this.config.baseUrl}/v1/jobs/${jobId}/output`;
  }

  /**
   * Resolve the API output endpoint's 302 to the underlying B2 presigned
   * URL, using Bearer auth on the initial request. Returns the final
   * URL that has its signature in the query string and doesn't need
   * any auth header — safe to hand to chrome.downloads.download.
   *
   * Why not just pass the API URL with `headers: [{Authorization}]` to
   * chrome.downloads.download? MV3's headers option doesn't reliably
   * persist Authorization through 302 redirects, so Chrome's download
   * machinery ends up GET-ing the B2 URL with a stripped auth header
   * and B2 returns an error. The downloads tray shows the misleading
   * "Site wasn't available". This helper sidesteps it by doing the
   * auth + redirect resolution inside the SW where fetch() works
   * normally.
   *
   * The follow-up chrome.downloads.download fetches the same B2 URL a
   * second time, which is wasteful — B2 presigned URLs are multi-use
   * within their TTL, so this works. If B2 ever flips to single-use
   * signatures, switch to a blob-URL handoff via offscreen document.
   */
  async resolvedOutputUrl(jobId: string): Promise<string> {
    const res = await fetch(this.outputDownloadUrl(jobId), {
      headers: { Authorization: `Bearer ${this.config.apiKey}` },
      redirect: "follow",
    });
    if (!res.ok) {
      throw new Error(
        `resolveOutputUrl failed: ${res.status} ${await res.text().catch(() => "")}`,
      );
    }
    // We only need res.url (the final URL after the API's 302). Cancel
    // the body stream so chrome.downloads can re-fetch the same URL
    // without us holding the connection open.
    res.body?.cancel().catch(() => {});
    // The output endpoint must only ever redirect to Backblaze B2. Never
    // hand a non-allowlisted host to chrome.downloads — a compromised or
    // misconfigured API could otherwise steer the authenticated request
    // (and the download) to an attacker origin.
    assertB2Host(res.url);
    return res.url;
  }
}
