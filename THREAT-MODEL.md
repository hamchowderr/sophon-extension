# Threat model — SOPHON Compress extension

One-page threat model for the browser extension. Companion to
[`SECURITY.md`](./SECURITY.md) and
[`docs/store-submission/permission-justifications.md`](./docs/store-submission/permission-justifications.md).

## Assets

- **The user's SOPHON API key** — stored in `chrome.storage.local`. It is the
  user's billing identity: theft = financial impact (someone else can spend
  their encode budget).
- **The user's source video bytes** — fetched from a user-supplied URL and
  uploaded to the SOPHON API.
- **The encoded output** — downloaded via short-lived Backblaze B2 presigned
  URLs (themselves bearer credentials while valid).
- **The user's browsing activity** — the extension can observe media-request
  URLs on the active tab.

## Actors

- **The user** (trusted; initiates every action).
- **The SOPHON API** (`api.liqhtworks.xyz`) — trusted but auth'd with the
  user's key.
- **Arbitrary websites** the user visits or pastes URLs from (untrusted).
- **Other extensions / scripts** on the user's machine (untrusted).

## Trust boundaries

- page (untrusted) ⇄ content script ⇄ background SW (extension-trusted)
- background SW ⇄ SOPHON API (network, TLS)
- background SW ⇄ user-supplied source origin (network, untrusted response)
- SW ⇄ `chrome.storage.local` (key at rest)

## Top risks & mitigations

| # | Risk | Mitigation |
|---|------|------------|
| 1 | **API-key theft** | Key only in `storage.local` (never `.sync`, never bundled, never in URLs); sent only as `Authorization: Bearer` to an https base URL (plaintext `http` blocked except localhost). Never logged. |
| 2 | **Message-driven abuse** of the compress path by a hostile page/extension | No `externally_connectable`; both message listeners reject `sender.id !== runtime.id`. |
| 3 | **Open redirect / output exfil** | `resolvedOutputUrl` validates the final host is `*.backblazeb2.com` over https before handing it to `chrome.downloads`; presigned URLs are never logged. |
| 4 | **SSRF to internal hosts** via a crafted source URL | `assertFetchableUrl` blocks loopback / private / link-local / metadata hosts and non-http(s) schemes before any source or HLS fetch. (Hostname-literal check; DNS-rebinding is an accepted residual risk.) |
| 5 | **Passive browsing-activity capture** | The media-URL snooper records only the **active tab**, holds URLs in memory only, and never logs them; nothing is sent to SOPHON without an explicit compress click. |
| 6 | **Malicious upload / path traversal on download** | Source bytes are content-sniffed (magic bytes + min-size) before upload; download filenames are sanitized to a flat basename (no separators / `..` / reserved names). |
| 7 | **Remote code execution** | MV3 forbids remote code; no `eval`/`Function`/`scripting`; no CSP override; no third-party analytics. |

## Non-goals

- Defending the SOPHON platform API (separate audit).
- Defeating DNS rebinding in the source-URL guard.
- DRM circumvention — explicitly not done (YouTube/TikTok excluded).
