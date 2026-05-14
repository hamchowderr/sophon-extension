# Chrome Web Store listing

Copy-paste-ready field values for [https://chrome.google.com/webstore/devconsole](https://chrome.google.com/webstore/devconsole) → New Item.

## Listing details

### Name (45 char limit)

```
SOPHON Compress
```

### Summary (132 char limit)

```
Compress any video URL or on-page video through SOPHON's adaptive encoder. Smaller files, same quality. One click from your browser.
```

### Detailed description

```
SOPHON Compress runs your video through our adaptive HEVC encoder without leaving the browser. Paste a direct video URL, right-click any link or <video> element on a page, and the compressed file downloads to your device — usually 25–60% smaller than the original at perceptually identical quality.

Use it on:
• Any direct .mp4 / .mov / .mkv / .webm URL
• Videos embedded with <video> tags on news sites, blogs, and personal pages
• Screen recordings, conference uploads, podcast video assets

Behind the scenes:
• Source bytes flow from your browser to SOPHON's encoder using your account's API key
• sophon-auto picks the right encode profile based on the source's characteristics — H.264 prosumer files route to higher-effort presets, already-efficient sources get a lighter touch
• Output downloads to disk and lands in your SOPHON library at sophon.rs/account/encodes
• Every compression is billed against your existing plan — no separate extension subscription

Requirements:
• A SOPHON account at sophon.rs
• An API key generated in your account settings — paste it once into the extension and you're set

Not supported by design:
• YouTube and TikTok (the platforms prohibit user downloading)
• DRM-protected streams (Widevine / FairPlay / PlayReady)
• Twitter/X and Instagram are on the roadmap as separate releases

Open-source: github.com/Liqhtworks/sophon-extension
Privacy policy: sophon.rs/extension/privacy
```

### Category

```
Productivity
```

### Language

```
English (United States)
```

## Single-purpose statement

Chrome requires this in the listing — what is the *one* thing the extension does?

```
This extension compresses videos. Specifically, it lets the user submit a video URL (or right-click a video on the current page) and runs that file through SOPHON's adaptive HEVC encoder, returning the compressed output as a download. It performs no other action.
```

## Permission justifications

Paste these into the appropriate fields in the "Privacy practices" section. The full breakdown lives in [`permission-justifications.md`](permission-justifications.md) — Chrome typically only asks about `host_permissions` and any single-purpose-unrelated `permissions` entries.

### `<all_urls>` host permission

```
The extension fetches the user-supplied source video bytes from arbitrary origins (any site the user has chosen to compress a video from). It does not access page content, cookies, or storage from those origins beyond the single fetch needed to retrieve the video file the user explicitly requested.
```

### `storage`

```
Stores the user's SOPHON API key and a list of their recent compression jobs locally so the popup can display recent activity. No data is sent anywhere except to api.liqhtworks.xyz and the user-supplied video URL.
```

### `downloads`

```
Used to save the compressed video output to the user's device once SOPHON finishes encoding.
```

### `contextMenus`

```
Adds two right-click menu entries ("Compress with SOPHON" on links and videos) so the user can submit content without opening the popup.
```

### `activeTab` + `scripting`

```
The content script enumerates <video> elements on the current page when the user explicitly clicks "Find videos on this page" in the popup. No data is read from the page outside that user-initiated action.
```

### Remote code

```
This extension does not load or execute remote code. All JavaScript is bundled at build time and shipped as part of the .zip.
```

## Privacy policy URL

```
https://sophon.rs/extension/privacy
```

(Deploy [`privacy-policy.md`](privacy-policy.md) here before submitting.)

## Distribution

- **Visibility**: Public
- **Regions**: All regions

## Upload

The Web Store accepts a ZIP of the unpacked extension folder. Build then zip:

```bash
bun run build
cd dist && zip -r ../sophon-extension-chrome-0.1.0.zip . && cd ..
```

Upload `sophon-extension-chrome-0.1.0.zip` in the Item details → "Package" tab.
