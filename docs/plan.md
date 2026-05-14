# sophon-extension — plan

## Goal

A Chrome + Firefox extension that takes a video URL (or detected `<video>` element) and runs it through `sophon-auto`. User authenticates via API key, source bytes flow client-side from the browser → sophon-api `public_api` surface, output downloads to disk and lands in their `/account/encodes` library. Billed against their existing plan.

## Architecture

```
Extension                                  Sophon
─────────                                  ──────
popup.html  (paste URL, button)            sophon-api (public_api :443)
context menu (right-click link/video)        ├ POST /v1/uploads        ← create session
content script (find <video>)                ├ PUT  /v1/uploads/{id}   ← chunked bytes
background SW (orchestrates)                 ├ POST /v1/jobs           ← profile=sophon-auto
   │                                         └ GET  /v1/jobs/{id}      ← poll status
   ├─ resolves URL → bytes
   │   ├─ direct URL: fetch()
   │   ├─ <video> with non-blob src: fetch()
   │   ├─ Twitter HLS: webRequest snoop + ffmpeg.wasm mux  [phase 2]
   │   └─ Instagram: page-JSON parse + webRequest snoop    [phase 3]
   │
   └─ chrome.downloads.download(presigned_output_url)
```

**Manifest version**: MV3 for both browsers (Firefox supports MV3 from 109+). Single codebase via `webextension-polyfill`.

**Bundling**: Vite + TypeScript, React for the popup + options. ffmpeg.wasm lazy-loaded — phase 1 doesn't need it.

## Auth

Phase 1: **API key paste** in extension options. Stored in `chrome.storage.local` (encrypted at rest on Chrome ≥ 116 / Firefox via OS keychain). All requests use `Authorization: Bearer <key>` against `api.liqhtworks.xyz` (the public_api surface; override in options if pointing at staging or local-dev).

Phase 4 (later, polish): OAuth-ish — extension opens `sophon.rs/extension/auth?callback=...`, user signs in to the webapp, server issues a scoped API key + redirects back with it. Removes the manual key-paste step.

## Source acquisition (phased)

| Phase | Sources | How | Effort |
|---|---|---|---|
| **1** | Direct URLs (`.mp4`, `.mov`, …) + on-page `<video>` with non-blob `src` | `fetch()` in extension; content script reads `videoElement.src` and `<source>` children | ~1 week |
| **2** | Twitter / X (HLS) | `chrome.webRequest.onBeforeRequest` filter on `*.m3u8`; once captured, fetch master + variant + `.ts` segments; ffmpeg.wasm remux to MP4; upload | ~1 week |
| **3** | Instagram (public + logged-in) | Parse `<script>` JSON in page for `xdt_shortcode_media.video_url`; webRequest fallback when the JSON is hidden | ~1 week |

The phase-1 fetch path covers maybe half of real-world "compress this video" cases without any per-site code. Phases 2/3 are committed maintenance burden — each platform breaks roughly every few months.

## UX entry points (all phase 1)

1. **Toolbar popup**: paste-URL field + "Compress" button + last-5 encodes list (links into `/account/encodes`)
2. **Right-click on link**: "Compress with SOPHON" — sends the link's `href` into the compression pipeline
3. **Right-click on `<video>` element**: same, but reads `video.currentSrc`
4. **Content-script overlay**: small unobtrusive SOPHON button rendered over detected `<video>` elements (off by default, toggle in options)

## Output

After `status = 'completed'`:
1. Extension calls `GET /v1/jobs/{id}` → presigned output URL
2. `chrome.downloads.download()` triggers a save-as
3. Popup shows "View in library" link to `/account/encodes/{id}` — the job is already there because we hit the public_api surface tied to the user's org

## Billing

Each compression = one job on the user's existing public_api plan. EnforceLadder VMAF (stricter quality contract than webapp_encode's ObserveOnly). No special extension SKU — the API key is the billing identity, same as direct API users today.

## Risks + open questions

- **MV3 service-worker lifecycle**: Chrome kills idle service workers in ~30s. Long uploads (~minutes for big files) must keep the SW alive via `chrome.alarms` or move the upload into the popup tab (which stays open). Plumbing work but a known pattern.
- **Browser memory limits**: ~2GB process cap. For 4K-source uploads we should stream the upload (chunked PUT) instead of buffering the whole file. sophon-api already supports chunked uploads.
- **Per-platform adapters break**: see above. Plan for ~2 hrs of patching every few months per platform once #2 + #3 ship.
- **Distribution review timelines**: Chrome Web Store ~1-2 weeks first review; Firefox AMO ~1 week. The broad `host_permissions: <all_urls>` will need a justification ("user-initiated download of media the user has access to").
- **Legal disclaimer**: on first run, present "I have the right to compress this content" checkbox. Standard hygiene for any third-party media tool.

## What's NOT in scope

- YouTube, TikTok (per the conversation)
- DRM-protected content of any kind
- Server-side fetching — extension does all source acquisition client-side using the user's session
- Pasting whole playlist URLs (single video only for v1)
- Mobile browsers (extensions aren't really a thing on iOS Safari / Chrome iOS)
- Batch / queue mode — one video at a time
- Auto-detect-and-compress (the user always confirms)

## Phasing

| Phase | Scope | Time | Ship-blocker for? |
|---|---|---|---|
| **1** | Extension scaffold, popup + context menu, API-key auth, direct-URL + `<video>` source, sophon-api public_api integration, download flow, Web Store submissions | 1 week | Public beta launch |
| **2** | Twitter/X adapter + ffmpeg.wasm bundle | 1 week | Marketing push if Twitter is where customers live |
| **3** | Instagram adapter | 1 week | Same |
| **4** | OAuth-style webapp login flow | 2-3 days | "Polished v1" |

Phase 1 is the only phase that has to ship before launch. 2/3/4 are independent and can land in any order based on customer signal.
