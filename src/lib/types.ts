// Mirrors the sophon-api OpenAPI types we depend on. Trimmed to only
// the shapes the extension actually reads — full SDK typings would
// drag in too much weight for a 5MB extension bundle.

export type UploadSession = {
  // Real API field name is `id`, not `upload_id`. Keep the wire shape
  // identical here so we can JSON.parse without remapping.
  id: string;
  chunk_size: number;
  total_chunks: number;
  expires_at: string;
};

export type Job = {
  id: string;
  status:
    | "queued"
    | "uploaded"
    | "probing"
    | "encoding"
    | "muxing"
    | "uploading_output"
    | "completed"
    | "failed"
    | "canceled";
  // Nested `progress` object on the GET /v1/jobs/{id} shape.
  //   - `percent`       overall pipeline progress, 0–100
  //   - `phase_percent` progress within the current phase (e.g. the
  //                     encode) — the granular signal the runner shows
  //                     while encoding
  //   - `stage`/`phase` server-side phase labels (unused; we map our
  //                     own labels off `status`)
  // Extra fields (fps, eta_seconds, frames_*) are ignored.
  progress?: {
    stage?: string | null;
    phase?: string | null;
    percent?: number;
    phase_percent?: number | null;
  };
  saved_percent: number | null;
  output: {
    state: "pending" | "available";
    container: string | null;
    bytes: number | null;
  };
  source: { name: string | null; bytes: number };
  error?: string;
};

export type SophonApiConfig = {
  baseUrl: string;
  apiKey: string;
};
