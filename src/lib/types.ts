// Mirrors the sophon-api OpenAPI types we depend on. Trimmed to only
// the shapes the extension actually reads — full SDK typings would
// drag in too much weight for a 5MB extension bundle.

export type UploadSession = {
  upload_id: string;
  upload_url: string;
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
  progress_pct: number;
  saved_percent: number | null;
  output: {
    state: "pending" | "available";
    url: string | null;
    bytes: number | null;
  };
  source: {
    name: string | null;
    bytes: number;
  };
  error?: { code: string; detail: string };
};

export type SophonApiConfig = {
  baseUrl: string;
  apiKey: string;
};
