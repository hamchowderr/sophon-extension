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
    | "probing"
    | "encoding"
    | "muxing"
    | "uploading_output"
    | "completed"
    | "failed"
    | "canceled";
  // Field name on the wire is `progress.pipeline_percent` inside a
  // nested `progress` object; for now we only need the top-level
  // numeric progress that comes back as `progress_pct` on listJobs and
  // is mirrored as `pipeline_percent` on the full GET shape. Read the
  // ones we use and let extra fields be ignored.
  progress?: { pipeline_percent?: number; encode_percent?: number };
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
