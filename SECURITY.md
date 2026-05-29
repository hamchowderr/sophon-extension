# Security Policy

## Reporting a vulnerability

Email **security@liqhtworks.xyz** (or **legal@liqhtworks.xyz**) with:

- a description of the issue and its impact,
- steps to reproduce (a proof-of-concept is appreciated),
- the extension version (see `public/manifest.json` → `version`) and browser.

Please do **not** open a public GitHub issue for security reports. We aim to
acknowledge within 3 business days and to ship a fix or mitigation for
confirmed high-severity issues promptly. We'll credit reporters who want it.

## Supported versions

Only the latest published version on the Chrome Web Store and Firefox AMO is
supported. The extension is a thin client; server-side issues in the SOPHON
API (`api.liqhtworks.xyz`) are handled separately by Lightworks.

## Scope

In scope: the extension code in this repo (background service worker, content
script, popup/options pages, and the SOPHON API client). The threat model is
documented in [`THREAT-MODEL.md`](./THREAT-MODEL.md).

Out of scope: the SOPHON platform API, Backblaze B2, and any third-party site
the user chooses to fetch a video from.
