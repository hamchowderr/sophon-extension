# Firefox AMO listing

Copy-paste-ready field values for [https://addons.mozilla.org/developers](https://addons.mozilla.org/developers) → Submit a New Add-on.

## Submission type

**Listed** (public AMO) for the launch. Listed submissions take ~1 week for first review but show up in AMO search and get update notifications via Firefox's built-in add-on UI.

Unlisted ("self-distribution") is faster (often < 1 day, automated) but the extension would only be installable via direct download. Save that for staging builds.

## Listing details

### Name

```
SOPHON Compress
```

### Add-on URL slug

```
sophon-compress
```

### Summary (250 char limit)

```
Compress any video URL or on-page video through SOPHON's adaptive HEVC encoder. Paste a link or right-click a video; the compressed file downloads to your device — typically 25–60% smaller at perceptually identical quality.
```

### Description (no length limit but ~1000 char is the sweet spot)

```
SOPHON Compress runs your video through our adaptive HEVC encoder without leaving the browser.

How it works:
• Paste a direct video URL (.mp4 / .mov / .mkv / .webm) into the popup, OR right-click any link or <video> element on a page
• The extension uploads the source to SOPHON using your account's API key
• sophon-auto picks the right encode profile based on the source's characteristics
• Output downloads to disk and lands in your SOPHON library

Requirements:
• A SOPHON account at sophon.rs
• An API key generated in your account settings — paste it once and you're set

Not supported by design:
• YouTube and TikTok (platforms prohibit user downloading)
• DRM-protected streams

Twitter/X and Instagram are on the roadmap as separate releases.

Open-source: https://github.com/Liqhtworks/sophon-extension
Privacy policy: https://sophon.rs/extension/privacy
```

### Category

```
Photos, Music & Videos
```

### Tags

```
video, compression, hevc, sophon, encoder
```

### License

```
Apache License, Version 2.0
```

Matches the `LICENSE` file in the repo.

## Source code requirement

AMO requires **source code submission** when the published bundle is "machine-generated" or otherwise non-readable. Our Vite build qualifies — the reviewer needs to be able to reproduce the dist ZIP from the source.

Source ZIP contents (everything Vite needs):

```
src/
public/
package.json
bun.lock
vite.config.ts
tsconfig.json
README.md
LICENSE
```

Build instructions to include in the AMO "source code" form:

```
Requires: bun (https://bun.com/install) or Node.js 18+
Build:
  bun install
  bun run build:firefox
Output: dist-firefox/ — load as Temporary Add-on via about:debugging
```

## Privacy policy URL

```
https://sophon.rs/extension/privacy
```

## Reviewer notes

Paste this into the "Notes for the reviewer" field:

```
SOPHON Compress is a video-compression utility. The user pastes a video URL or right-clicks a <video> element, and the extension uploads that file to api.liqhtworks.xyz (the SOPHON public API) for HEVC encoding, then downloads the compressed result.

Test account:
• Create a free account at sophon.rs, generate an API key in /account/general
• Paste the key into the extension's options page
• Paste any direct video URL into the popup and click "Compress with sophon-auto"

The first-run rights disclaimer must be accepted before any compression. To test it, open the options page and click "Revoke" under Terms — the popup will re-prompt on next use.

The extension does not load remote code; all JavaScript is bundled via Vite at build time. host_permissions: <all_urls> is required because the user supplies the source URL — we can't know its origin in advance. We do not read page content beyond the single fetch the user explicitly initiates.
```

## Upload

The AMO accepts a ZIP of the unpacked extension folder. Build then zip:

```bash
bun run build:firefox
cd dist-firefox && zip -r ../sophon-extension-firefox-0.1.0.zip . && cd ..
```

Plus the source ZIP separately:

```bash
zip -r sophon-extension-source-0.1.0.zip \
  src public package.json bun.lock vite.config.ts tsconfig.json README.md LICENSE
```

Upload both in the AMO submission flow.
