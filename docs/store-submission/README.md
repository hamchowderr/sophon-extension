# Store submission package

Everything needed to submit SOPHON Compress to the Chrome Web Store and Firefox AMO, organized so the human submission step is mostly copy-paste.

## Contents

- [`chrome-web-store.md`](chrome-web-store.md) — Chrome Web Store listing fields (title, summary, description, single-purpose statement)
- [`amo.md`](amo.md) — Firefox AMO listing fields
- [`permission-justifications.md`](permission-justifications.md) — per-permission rationale for the reviewer
- [`privacy-policy.md`](privacy-policy.md) — privacy policy text; deploy at `sophon.rs/extension/privacy` before submitting

## Pre-submission checklist

Everything below should be true before hitting "Submit" on either store.

### Code

- [x] `bun run build` produces a clean `dist/` (Chrome MV3)
- [x] `bun run build:firefox` produces a clean `dist-firefox/` (Firefox MV3 with `browser_specific_settings.gecko`)
- [x] First-run rights disclaimer gates all compress entry points
- [x] No `console.log` of user data in production builds
- [x] Icons at 16/48/128 land in both Chrome and Firefox builds

### Assets — TODO (human)

- [ ] Promo screenshots at 1280×800 (Chrome) — at least 1, up to 5 recommended:
  - popup with URL field
  - popup mid-encode (showing progress bar)
  - popup with recent jobs list
  - options page with API key field
  - first-run disclaimer screen
- [ ] Promo screenshots at 1280×800 (AMO) — same set works, AMO accepts the same dimensions
- [ ] Small promo tile 440×280 (Chrome — optional but increases visibility on the store front page)
- [ ] Marquee promo tile 1400×560 (Chrome — required if Featured)

Screenshots should be captured from a real install, not mocked. Load the extension via `chrome://extensions` → Load Unpacked → `dist/`, then use macOS screenshot or `chrome --headless --screenshot` against the popup HTML.

### Privacy policy hosting — TODO (human)

- [ ] Deploy [`privacy-policy.md`](privacy-policy.md) as `https://sophon.rs/extension/privacy` (or wherever fits sophon-landing's routes)
- [ ] URL goes into both store listings — Chrome Web Store has a dedicated field; AMO has it under "Privacy & Security"

### Accounts

- [ ] Chrome Web Store **publisher account** ($5 one-time registration fee, separate from any Google personal/workspace account; existing `liqhtworks.xyz` workspace can host it)
- [ ] Firefox AMO **developer account** (free, requires email confirmation; can use the same address as the Chrome publisher)

### Distribution

- [ ] After Chrome submission: ZIP `dist/` as `sophon-extension-chrome-<version>.zip` and upload — the Web Store wants a ZIP not a folder
- [ ] After Firefox submission: same with `dist-firefox/` as `sophon-extension-firefox-<version>.zip`. AMO also requires the **source** ZIP because the extension is non-trivially transformed by Vite — include a separate source zip with `src/`, `public/`, `package.json`, `bun.lock`, `vite.config.ts`, `tsconfig.json`

The `bun run package` script in `package.json` produces the dist ZIPs. Source ZIP is a manual step today; we can add a script for it if it gets annoying.

## Review timelines (typical)

- **Chrome Web Store**: 1–2 weeks for first submission; ~2 business days for subsequent versions
- **Firefox AMO**: ~1 week for first listed submission; ~1–3 business days afterwards. (Unlisted "self-distribution" is faster — < 1 day, often automated — but the extension won't appear in the AMO search.)

Both stores can ask follow-up questions during review. Most common: "justify `<all_urls>`," which we pre-answer in [`permission-justifications.md`](permission-justifications.md).
