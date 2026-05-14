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

  async createJob(opts: { uploadId: string; profile?: string }): Promise<{ id: string }> {
    const res = await fetch(`${this.config.baseUrl}/v1/jobs`, {
      method: "POST",
      headers: {
        ...this.authHeaders(),
        "Content-Type": "application/json",
        "Idempotency-Key": uuidv4(),
      },
      body: JSON.stringify({
        source: { type: "upload", upload_id: opts.uploadId },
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
   * server redirects to a short-lived presigned URL — `chrome.downloads`
   * follows the 302 automatically. Auth header has to ride on the
   * initial request, which is why we pass it via `chrome.downloads.download`'s
   * `headers` option in the runner.
   */
  outputDownloadUrl(jobId: string): string {
    return `${this.config.baseUrl}/v1/jobs/${jobId}/output`;
  }
}
