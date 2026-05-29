// Minimal HLS handler: parse an m3u8 manifest, walk to the highest-
// bandwidth variant if it's a master, fetch the init segment + every
// media segment, and return them concatenated as a single Blob.
//
// Why this works without ffmpeg.wasm:
//   - fMP4 (CMAF) segments are byte-concatenable: init.mp4 + seg1.m4s
//     + seg2.m4s + … forms a valid fragmented MP4 file that ffprobe
//     and the rest of sophon-api's pipeline accept directly.
//   - MPEG-TS segments (.ts) are also byte-concatenable — each .ts
//     packet self-syncs on the 0x47 byte.
// In both cases the result is a valid container that the worker can
// probe + transcode.
//
// What we deliberately skip:
//   - Encryption (EXT-X-KEY). Twitter / IG video isn't typically
//     encrypted; if we hit it we throw `hls_encrypted` and the user
//     pastes the source URL by hand.
//   - DASH MPD playlists — separate format with a different parser.
//   - Live HLS streams (EXT-X-PLAYLIST-TYPE: EVENT / no
//     EXT-X-ENDLIST). The fetch loop would race against new segments
//     being added; out of scope for v1.

import { assertFetchableUrl } from "./url-guard";

export type HlsPlaylist = {
  initUrl?: string;
  segmentUrls: string[];
  containerHint: "mp4" | "mp2t";
};

export async function fetchAndParseHlsManifest(
  manifestUrl: string,
): Promise<HlsPlaylist> {
  // Same SSRF guard as the direct-MP4 path — the manifest URL and every
  // URL it resolves (variants, init, segments) is user-influenced.
  assertFetchableUrl(manifestUrl);
  const res = await fetch(manifestUrl);
  if (!res.ok) throw new Error(`hls_manifest_fetch_failed_${res.status}`);
  const text = await res.text();
  if (!text.includes("#EXTM3U")) throw new Error("hls_not_a_manifest");

  if (text.includes("#EXT-X-KEY:METHOD")) {
    // The key declaration includes the encryption method. NONE is fine
    // but rare to declare explicitly — anything other than NONE breaks
    // byte-concatenation.
    const m = text.match(/#EXT-X-KEY:METHOD=(\w+)/);
    if (m && m[1] !== "NONE") throw new Error(`hls_encrypted: ${m[1]}`);
  }

  // Master vs media playlist: master contains EXT-X-STREAM-INF
  // declarations naming variant playlist URIs.
  if (text.includes("#EXT-X-STREAM-INF")) {
    const variantUrl = pickHighestBandwidthVariant(text, manifestUrl);
    return fetchAndParseHlsManifest(variantUrl);
  }

  return parseMediaPlaylist(text, manifestUrl);
}

function pickHighestBandwidthVariant(text: string, baseUrl: string): string {
  const lines = text.split(/\r?\n/);
  let bestBw = -1;
  let bestUri = "";
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line || !line.startsWith("#EXT-X-STREAM-INF")) continue;
    const bwMatch = line.match(/BANDWIDTH=(\d+)/);
    const next = lines[i + 1]?.trim();
    if (!bwMatch || !next || next.startsWith("#")) continue;
    const bw = Number.parseInt(bwMatch[1] ?? "0", 10);
    if (bw > bestBw) {
      bestBw = bw;
      bestUri = next;
    }
  }
  if (!bestUri) throw new Error("hls_no_variant_in_master");
  return new URL(bestUri, baseUrl).href;
}

function parseMediaPlaylist(text: string, baseUrl: string): HlsPlaylist {
  const lines = text.split(/\r?\n/);
  let initUrl: string | undefined;
  const segmentUrls: string[] = [];
  let hasM4s = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#EXT-X-MAP:")) {
      const uriMatch = line.match(/URI="([^"]+)"/);
      if (uriMatch && uriMatch[1]) initUrl = new URL(uriMatch[1], baseUrl).href;
      continue;
    }
    if (line.startsWith("#")) continue;
    const segUrl = new URL(line, baseUrl).href;
    segmentUrls.push(segUrl);
    if (/\.m4s(\?|$)/i.test(segUrl)) hasM4s = true;
  }
  if (segmentUrls.length === 0) throw new Error("hls_no_segments");

  // EXT-X-MAP usually implies fMP4. .m4s extension is the other
  // strong signal. Default to mp4 when in doubt — modern HLS is
  // overwhelmingly fMP4 in 2026.
  const containerHint: "mp4" | "mp2t" = initUrl || hasM4s ? "mp4" : "mp2t";
  return { initUrl, segmentUrls, containerHint };
}

/**
 * Fetch every part of the playlist (init + segments) and return a
 * single Blob. `onProgress` is called after each segment lands so the
 * popup can show download progress; `done` excludes the init segment
 * from the count since one tiny header doesn't really represent
 * progress.
 */
export async function fetchHlsPlaylistAsBlob(
  playlist: HlsPlaylist,
  onProgress?: (done: number, total: number) => void,
): Promise<Blob> {
  const parts: ArrayBuffer[] = [];
  const total = playlist.segmentUrls.length;

  if (playlist.initUrl) {
    assertFetchableUrl(playlist.initUrl);
    const res = await fetch(playlist.initUrl);
    if (!res.ok) throw new Error(`hls_init_fetch_failed_${res.status}`);
    parts.push(await res.arrayBuffer());
  }

  for (let i = 0; i < playlist.segmentUrls.length; i++) {
    const segUrl = playlist.segmentUrls[i]!;
    assertFetchableUrl(segUrl);
    const res = await fetch(segUrl);
    if (!res.ok) {
      throw new Error(`hls_segment_fetch_failed_${res.status}: ${segUrl}`);
    }
    parts.push(await res.arrayBuffer());
    onProgress?.(i + 1, total);
  }

  const mime = playlist.containerHint === "mp4" ? "video/mp4" : "video/mp2t";
  return new Blob(parts, { type: mime });
}
