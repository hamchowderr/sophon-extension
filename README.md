# sophon-extension

Chrome + Firefox extension that compresses videos via `sophon-auto`. Paste a URL (or right-click a video on a page) and the bytes flow client-side to the [sophon-api](https://github.com/Liqhtworks/sophon-api) `public_api` surface using your API key. Output downloads to disk and lands in your `/account/encodes` library.

**Status**: phase-1 scaffold — manifest, popup, options, background SW, and content script all wired up; SophonClient stubbed. Source acquisition (direct URLs + on-page `<video>` elements) is the next milestone. See [`docs/plan.md`](docs/plan.md).

## Out of scope

YouTube and TikTok are not supported by design. Twitter and Instagram are phase 2/3 and require per-site adapters that we'll add separately.

## Develop

```bash
bun install
bun run build     # outputs dist/        for Chrome
bun run build:firefox  # outputs dist-firefox/  for Firefox
```

Load the unpacked extension:

- **Chrome**: `chrome://extensions` → enable Developer Mode → Load Unpacked → pick `dist/`
- **Firefox**: `about:debugging#/runtime/this-firefox` → Load Temporary Add-on → pick `dist-firefox/manifest.json`

For iterative dev, `bun run dev` rebuilds on save. Reload the extension in the browser UI after each rebuild.

## Architecture

```
Extension                                  Sophon
─────────                                  ──────
popup.html  (paste URL, button)            sophon-api (public_api)
context menu (right-click link/video)        ├ POST /v1/uploads
content script (find <video>)                ├ PUT  /v1/uploads/{id}/chunks/{n}
background SW (orchestrates)                 ├ POST /v1/jobs
   │                                         └ GET  /v1/jobs/{id}
   ├─ resolves URL → bytes
   │   ├─ direct URL: fetch()
   │   ├─ <video> with non-blob src: fetch()
   │   ├─ Twitter HLS: webRequest snoop + ffmpeg.wasm mux  [phase 2]
   │   └─ Instagram: page-JSON parse + webRequest snoop    [phase 3]
   │
   └─ chrome.downloads.download(presigned_output_url)
```

## Layout

```
src/
  popup/           Toolbar popup UI (React)
  options/         API-key entry + base URL (React)
  background/      MV3 service worker — context menus, message bus
  content/         Per-page <video> discovery
  lib/             SophonClient, auth helpers, types
  shared/          Cross-context message types
public/
  manifest.json    MV3 manifest (Vite copies + Firefox-adjusts at build time)
  icons/           PNG icons — drop real assets here before Web Store submission
docs/
  plan.md          Full plan, including phases 2/3/4
```

## Billing

Each compression runs as a `public_api` job billed against the API key's org. Same per-encode pricing as direct API users — no special extension SKU. EnforceLadder VMAF (the stricter quality contract than webapp_encode's ObserveOnly).

## Distribution

- **Chrome Web Store**: manual review, ~1–2 weeks first time. The `<all_urls>` host permission needs a justification ("user-initiated download of media the user has access to").
- **Firefox AMO**: ~1 week review.

## License

Apache 2.0.
