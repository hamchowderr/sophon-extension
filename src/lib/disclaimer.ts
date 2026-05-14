import browser from "webextension-polyfill";

// First-run rights gate. The user has to accept once that they own
// or have permission to compress the content they paste into the
// extension. We store the timestamp of acceptance (not a boolean) so
// that future term-of-service revisions can invalidate prior consents
// by bumping a min-required timestamp.

const KEY = "disclaimer_accepted_at";

export async function isDisclaimerAccepted(): Promise<boolean> {
  const stored = await browser.storage.local.get(KEY);
  const value = stored[KEY];
  return typeof value === "number" && value > 0;
}

export async function acceptDisclaimer(): Promise<void> {
  await browser.storage.local.set({ [KEY]: Date.now() });
}

export async function clearDisclaimer(): Promise<void> {
  await browser.storage.local.remove(KEY);
}
