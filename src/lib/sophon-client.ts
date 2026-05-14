import type { Job, SophonApiConfig, UploadSession } from "./types";

// Thin sophon-api client. Phase-1 surface only: create upload session,
// PUT chunks, create job, poll status. The full SDK lives elsewhere —
// this is a deliberately tiny wrapper so we don't pay the SDK's bundle
// cost in every browser-extension install.

export class SophonClient {
  constructor(private readonly config: SophonApiConfig) {}

  private headers(): HeadersInit {
    return {
      Authorization: `Bearer ${this.config.apiKey}`,
      "Content-Type": "application/json",
    };
  }

  async createUploadSession(opts: {
    fileName: string;
    fileSize: number;
    mimeType: string;
  }): Promise<UploadSession> {
    const res = await fetch(`${this.config.baseUrl}/v1/uploads`, {
      method: "POST",
      headers: this.headers(),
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

  async uploadChunk(uploadId: string, chunkIndex: number, blob: Blob): Promise<void> {
    const res = await fetch(
      `${this.config.baseUrl}/v1/uploads/${uploadId}/chunks/${chunkIndex}`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${this.config.apiKey}`,
          "Content-Type": "application/octet-stream",
        },
        body: blob,
      },
    );
    if (!res.ok) {
      throw new Error(`uploadChunk(${chunkIndex}) failed: ${res.status} ${await res.text()}`);
    }
  }

  async finalizeUpload(uploadId: string): Promise<void> {
    const res = await fetch(`${this.config.baseUrl}/v1/uploads/${uploadId}/finalize`, {
      method: "POST",
      headers: this.headers(),
    });
    if (!res.ok) {
      throw new Error(`finalizeUpload failed: ${res.status} ${await res.text()}`);
    }
  }

  async createJob(opts: {
    uploadId: string;
    profile?: string;
  }): Promise<{ id: string }> {
    const res = await fetch(`${this.config.baseUrl}/v1/jobs`, {
      method: "POST",
      headers: this.headers(),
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
      headers: this.headers(),
    });
    if (!res.ok) {
      throw new Error(`getJob failed: ${res.status} ${await res.text()}`);
    }
    return (await res.json()) as Job;
  }

  async listJobs(opts: { limit?: number } = {}): Promise<{ jobs: Job[] }> {
    const url = new URL(`${this.config.baseUrl}/v1/jobs`);
    if (opts.limit) url.searchParams.set("limit", String(opts.limit));
    const res = await fetch(url, { headers: this.headers() });
    if (!res.ok) {
      throw new Error(`listJobs failed: ${res.status} ${await res.text()}`);
    }
    return (await res.json()) as { jobs: Job[] };
  }
}
