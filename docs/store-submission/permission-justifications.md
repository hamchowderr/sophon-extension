# Permission justifications

Every permission in `public/manifest.json`, with rationale for the store reviewer. Both Chrome Web Store and Firefox AMO ask for these; they're stricter on `<all_urls>`-class permissions and on anything that doesn't visibly support the single-purpose statement.

| Permission | Why | Used by |
|---|---|---|
| `host_permissions: <all_urls>` | The user supplies the source video URL. It can be any origin (a creator's personal site, a customer's CMS, a CDN URL pasted from chat). We can't know the origin in advance, so we cannot enumerate hosts. Each fetch is initiated by an explicit user action (popup submit or right-click) and reads only the single resource the user pointed at. No background access, no automated crawling, no content-script reads beyond on-demand `<video>` enumeration. | `src/lib/runner.ts` (single `fetch()` call against the user-supplied URL) |
| `storage` | Persists the user's SOPHON API key, base URL override, first-run disclaimer acceptance, and the last-N compression jobs (`recent_jobs`). All values land in `chrome.storage.local` — nothing leaves the device except the bytes the user explicitly compresses. | `src/lib/auth.ts`, `src/lib/recent-jobs.ts`, `src/lib/disclaimer.ts` |
| `downloads` | Saves the compressed video output to the user's device once SOPHON finishes encoding. We call `chrome.downloads.download(presignedUrl)` exactly once per completed job. | `src/lib/runner.ts` (post-completion download) |
| `contextMenus` | Registers two right-click menu entries — "Compress with SOPHON" on links and on `<video>` elements — so the user can submit content without opening the popup first. | `src/background/index.ts` (`runtime.onInstalled`) |
| `activeTab` | Required by Firefox AMO for the content script to talk to the active tab in response to a user action (popup → "find videos on this page"). On Chrome the `<all_urls>` host permission alone is sufficient, but `activeTab` makes the intent explicit and matches AMO's expectations. | `src/background/index.ts` (`tabs.sendMessage`) |
| `scripting` | Reserved for future use — phase-2b HLS adapter may inject a small probe to capture the player's manifest URL. Listed up-front so we don't trigger a re-review when that ships. | (none yet — phase 2b) |
| `webRequest` | Observes media-type requests on the active tab to discover the URL of a playing video (e.g. a Twitter/X tweet's `.mp4`). Read-only: we never block, redirect, or modify the request — only record the URL so the user can compress that file with one click instead of finding it themselves. | `src/lib/page-video-snooper.ts` |
| `tabs` | Lets the popup ask the SW for the active tab id so it can look up any captured video URL for that tab. The popup never reads tab contents or browsing history. | `src/lib/page-video-snooper.ts` (`tabs.query`) |

## What the extension does NOT use

Worth saying out loud in the reviewer notes — these are the permissions an automated reviewer might *expect* a "compression" extension to want but we deliberately do not request:

- ❌ `cookies` — we don't read or set cookies on any origin. The source fetch reuses the user's existing browser cookies for whatever site they're pulling from, but we don't inspect or persist them.
- ❌ `tabs` (full permission) — we use only `activeTab`, scoped to user-initiated interactions.
- ❌ `webRequestBlocking` — we use the observe-only `webRequest.onBeforeRequest` to discover playing-video URLs, never to block or modify network traffic. MV3 dropped `webRequestBlocking` entirely; blocking would require `declarativeNetRequest`, which we don't request.
- ❌ Any host permission narrower than `<all_urls>` — we considered listing major hosting domains explicitly (vimeo.com, dropbox.com, b2.backblazeb2.com, …) but the long tail of "creator pastes a URL from their personal site" makes that impractical. `<all_urls>` plus the documented user-initiated-only behavior is the honest answer.
- ❌ Remote code loading — `chrome.scripting.executeScript` is only ever called with `func:` parameters defined in the bundled source, never `files:` or arbitrary URLs.

## Reviewer-questions cheat sheet

Pre-answers for the most common store-reviewer follow-ups:

**Q: Why does this extension need to access "all websites"?**
A: The user pastes or right-clicks an arbitrary video URL. The fetch target is determined by the user, not the extension. We cannot enumerate hosts in advance because users compress videos from creator personal sites, CDNs, customer-hosted assets, etc.

**Q: Does this extension collect any browsing data?**
A: No. The extension makes exactly one `fetch()` per compression — at the URL the user explicitly submitted. We do not read page contents, browsing history, cookies, or form data from any visited site.

**Q: Where do uploaded videos go?**
A: To `api.liqhtworks.xyz`, the SOPHON public API, authenticated with the user's own API key. Storage and processing are governed by SOPHON's terms of service.

**Q: Is the extension's behavior limited to user-initiated actions?**
A: Yes. The extension is dormant until the user clicks the toolbar icon, right-clicks a compatible link / video, or presses the compress button. No background polling, no telemetry, no analytics.

**Q: Does this circumvent any platform's DRM or TOS?**
A: No. We don't decrypt DRM-protected streams (Widevine, FairPlay, PlayReady), and we deliberately exclude YouTube and TikTok where downloading is against the platform's terms.
