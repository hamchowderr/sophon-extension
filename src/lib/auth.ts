import browser from "webextension-polyfill";

// chrome.storage.local is encrypted at rest on Chrome ≥ 116 / Firefox via
// the OS keychain. Good enough for an API key the user pastes; we'd want
// a stronger story (eg. OS-keychain via native messaging) before storing
// a long-lived OAuth refresh token, but that's phase 4.

const API_KEY = "sophon_api_key";
const API_BASE_URL = "sophon_api_base_url";

// Default to api.liqhtworks.xyz (the public_api surface deployed on
// espresso — see api-deploy.yml's SOPHON_ESPRESSO_EDGE_URL). Override
// in options for staging / local-dev. A future sophon.rs-branded
// api.* hostname can land here once DNS is wired up.
const DEFAULT_BASE_URL = "https://api.liqhtworks.xyz";

export async function getApiKey(): Promise<string | null> {
  const stored = await browser.storage.local.get(API_KEY);
  const value = stored[API_KEY];
  return typeof value === "string" && value.length > 0 ? value : null;
}

export async function setApiKey(apiKey: string): Promise<void> {
  await browser.storage.local.set({ [API_KEY]: apiKey });
}

export async function clearApiKey(): Promise<void> {
  await browser.storage.local.remove(API_KEY);
}

export async function getBaseUrl(): Promise<string> {
  const stored = await browser.storage.local.get(API_BASE_URL);
  const value = stored[API_BASE_URL];
  return typeof value === "string" && value.length > 0 ? value : DEFAULT_BASE_URL;
}

export async function setBaseUrl(baseUrl: string): Promise<void> {
  await browser.storage.local.set({ [API_BASE_URL]: baseUrl });
}
