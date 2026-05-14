# SOPHON Compress — Privacy Policy

_Last updated: 2026-05-14_

This policy describes what the SOPHON Compress browser extension does with your data. The extension is a thin client for the SOPHON video-compression service (sophon.rs) and stores no data beyond what's required for it to function.

## What we collect

**Locally, in your browser** (`chrome.storage.local`):

- The SOPHON API key you paste into the options page
- An optional API base URL override (defaults to `https://api.liqhtworks.xyz`, the SOPHON public API)
- A timestamp recording your acceptance of the first-run rights disclaimer
- A list of your most recent compression jobs (up to 20), each containing the job ID, source filename, current stage, and — when complete — the saved-percent figure and a presigned URL pointing at your output in your SOPHON library

Nothing in `chrome.storage.local` ever leaves your device except as part of normal extension behavior described below.

**Sent to SOPHON when you compress a video**:

- The video bytes themselves, fetched from the URL you submitted
- The source filename and MIME type, derived from that URL
- Your API key, used to authenticate the upload and resulting encode job to your SOPHON account
- No referer, no page context, no browsing history, no other site data

These are sent only to `api.liqhtworks.xyz` (or the override you configured), only when you explicitly trigger a compression by clicking the popup button or selecting the right-click menu. They are governed by the SOPHON Terms of Service and Privacy Policy at sophon.rs.

**Sent to the source URL's origin**:

- A single `fetch()` request to retrieve the video bytes
- Whatever your browser would normally send when loading that URL (cookies the browser already has, default headers, etc.). The extension does not add or modify cookies, headers, or any other request data.

## What we do not collect

- Telemetry, analytics, or crash reports
- Browsing history, open tabs, or visited URLs (except the one you explicitly submit per compression)
- Page contents — the content script enumerates `<video>` elements only when you click "Find videos on this page" in the popup, and reads only the `src`, dimensions, and duration of those elements
- Any data about other extensions or your browser configuration
- Personal information beyond what's in your SOPHON account

## Third-party data flow

The only third party that receives any data from this extension is SOPHON's API, via your own account credentials. SOPHON's data practices are described at [sophon.rs/privacy](https://sophon.rs/privacy).

## Retention

Locally-stored data persists until you:

- Uninstall the extension (clears everything)
- Click "Clear API key" in the options page
- Click "Revoke" under Terms in the options page (clears disclaimer acceptance)

Server-side, compressed videos are stored according to your SOPHON plan's retention policy — typically 7 days. See sophon.rs for details.

## Children

This extension is not directed at children under 13 and we do not knowingly collect data from children.

## Changes

If this policy changes materially, the extension will prompt you to re-accept the first-run disclaimer on next use.

## Contact

Questions: support@sophon.rs

Open-source: [github.com/Liqhtworks/sophon-extension](https://github.com/Liqhtworks/sophon-extension)
