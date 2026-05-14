# sophon-extension

Chrome + Firefox extension that compresses videos via `sophon-auto`. Paste a URL (or right-click a video on a page) and the bytes flow client-side to the [sophon-api](https://github.com/Liqhtworks/sophon-api) `public_api` surface using your API key. Output downloads to disk and lands in your `/account/encodes` library.

**Status**: phase-2a shipped — direct video URLs, on-page `<video>` discovery, and Twitter/X video (both direct MP4 and HLS/fMP4 streams via in-browser segment concatenation) all work end-to-end. Instagram (phase 3) and ffmpeg.wasm-backed HLS remux for the long tail (phase 2b) still pending. See [`docs/plan.md`](docs/plan.md).

## Out of scope

YouTube and TikTok are not supported by design (TOS). DRM-protected streams are not supported (no client-side decryption). Instagram is on the phase-3 list.

## Develop

```bash
bun install
bun run build           # outputs dist/         for Chrome
bun run build:firefox   # outputs dist-firefox/ for Firefox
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
content script (find <video>)                ├ PUT  /v1/uploads/{id}/parts/{n}
background SW (orchestrates)                 ├ POST /v1/uploads/{id}/complete
   │                                         ├ POST /v1/jobs
   ├─ resolves URL → bytes                   ├ GET  /v1/jobs/{id}
   │   ├─ direct URL: fetch()                └ GET  /v1/jobs/{id}/output
   │   ├─ <video> non-blob src: fetch()           (302 → B2 presigned)
   │   └─ HLS .m3u8 (Twitter/X): walk
   │       manifest → fetch init + every
   │       .m4s segment → byte-concat
   │
   └─ chrome.downloads.download(B2 presigned url, no auth header)
```

## Layout

```
src/
  popup/           Toolbar popup UI (React)
  options/         API-key entry + base URL (React)
  background/      MV3 service worker — context menus, message bus
  content/         Per-page <video> discovery
  lib/
    sophon-client.ts   Thin wrapper over sophon-api's /v1/{uploads,jobs}
    runner.ts          fetch → upload → encode → poll → download
    hls.ts             Manifest parser + segment fetcher (Twitter/X)
    page-video-snooper.ts  webRequest listener → per-tab .mp4/.m3u8 capture
    auth.ts            chrome.storage wrappers for API key + base URL
    disclaimer.ts      first-run rights gate
    recent-jobs.ts     Last-20 history persisted to chrome.storage.local
  shared/          Cross-context message types
public/
  manifest.json    MV3 manifest (Vite copies + Firefox-adjusts at build time)
  icons/           PNG icons (dark + light variants at 16/48/128)
docs/
  plan.md          Full plan, including phases 2b/3/4
  store-submission/  Chrome Web Store + Firefox AMO submission package
```

## Billing

Each compression runs as a `public_api` job billed against the API key's org. Same per-encode pricing as direct API users — no special extension SKU. EnforceLadder VMAF (the stricter quality contract than webapp_encode's ObserveOnly).

## Distribution

Submitting to a store is mostly copy-paste from [`docs/store-submission/`](docs/store-submission/) (every form field and reviewer-facing string is pre-written there). The end-to-end is:

### 0. Pre-flight

- [ ] `bun install && bun run typecheck && bun run build && bun run build:firefox` all clean
- [ ] Test the loaded `dist/` against a real `sophon.rs` account — submit one Twitter compress, confirm the file lands in `~/Downloads/` and the job shows up at `sophon.rs/account/encodes`
- [ ] First-run disclaimer triggers before the first compress on a fresh install (revoke under Settings → Terms → Revoke to re-test)
- [ ] Bump `version` in `public/manifest.json` if this is an update (Chrome and AMO both require monotonically increasing versions)
- [ ] Deploy [`docs/store-submission/privacy-policy.md`](docs/store-submission/privacy-policy.md) somewhere public — recommend `sophon.rs/extension/privacy`. Both stores need the URL.
- [ ] Capture 3–5 screenshots at 1280×800 from a real install: popup with the URL field, popup mid-encode (progress bar visible), popup with a recent-jobs entry, options page with the API-key field, the disclaimer screen
- [ ] (Chrome only) Optional: 440×280 small promo tile and 1400×560 marquee tile

### 1. Chrome Web Store

Full listing copy: [`docs/store-submission/chrome-web-store.md`](docs/store-submission/chrome-web-store.md). Permission justifications (for the Privacy practices form): [`docs/store-submission/permission-justifications.md`](docs/store-submission/permission-justifications.md).

1. **Publisher account**. One-time $5 registration at the [Chrome Web Store Developer Console](https://chrome.google.com/webstore/devconsole). Use the `liqhtworks.xyz` Google Workspace if it exists; otherwise a dedicated Google account.
2. **Package the build**:

   ```bash
   bun run build
   cd dist && zip -r ../sophon-extension-chrome-0.1.0.zip . && cd ..
   ```

3. **Create the listing**: Console → New Item → upload the ZIP. Paste name / summary / detailed description / single-purpose statement from `chrome-web-store.md`.
4. **Privacy practices form**: select "Yes" for "does your extension collect any user data" (the API key is user data). Paste the per-permission justifications from `permission-justifications.md` into each field. Set the privacy policy URL.
5. **Store listing**: upload screenshots + (optional) promo tiles. Category: Productivity. Language: English (United States).
6. **Distribution**: Visibility = Public. Regions = All. Submit for review.

**Review timeline**: ~1–2 weeks for first submission, ~2 business days for subsequent versions. The reviewer's first question is almost always "why `<all_urls>`?" — `permission-justifications.md` pre-answers it.

### 2. Firefox AMO

Full listing copy: [`docs/store-submission/amo.md`](docs/store-submission/amo.md).

1. **Developer account**. Free, email confirmation at [addons.mozilla.org/developers](https://addons.mozilla.org/developers).
2. **Package both the build and the source** (AMO requires a reproducible source zip whenever the published bundle is machine-generated, which ours is via Vite):

   ```bash
   bun run build:firefox
   cd dist-firefox && zip -r ../sophon-extension-firefox-0.1.0.zip . && cd ..
   bun run package:source   # → sophon-extension-source.zip in repo root
   ```

3. **Submit a New Add-on**: AMO → Developer Hub → Submit. Choose **Listed**.
4. **Upload** the dist-firefox zip. AMO will scan it; expect zero blockers (the build is plain ES modules, no eval, no remote loading).
5. **Source code**: upload `sophon-extension-source.zip`. Paste the build instructions from `amo.md` into the form (the reviewer reproduces the bundle from your source to verify).
6. **Listing details**: name / summary / description / category / tags / license from `amo.md`. Paste the reviewer notes block (test-account walkthrough) into "Notes for the reviewer".
7. **Privacy policy URL**: same one Chrome got.
8. Submit.

**Review timeline**: ~1 week for first listed submission, ~1–3 business days afterwards. AMO's automated scanner reports first; a human reviewer follows up if needed. The "Notes for the reviewer" walkthrough makes that human reviewer's job easy and historically gets us through faster.

### 3. After approval

- **Chrome**: extension goes live within a few hours of approval. The Web Store listing URL stays stable across versions.
- **Firefox**: same — AMO publishes immediately after approval; the listing URL is stable.
- **Updates**: bump `version` in `public/manifest.json`, rebuild, repackage, re-upload through the same Developer Console / AMO page. Both stores auto-update installed copies once the new version is published.

For incident response (security CVE in a dep, broken endpoint, etc.) AMO has an "expedited review" request flow. Chrome doesn't — the only fast path there is "uninstall and reinstall later" or "publish a version that breaks gracefully and tell users to update."

## License

Apache 2.0.
