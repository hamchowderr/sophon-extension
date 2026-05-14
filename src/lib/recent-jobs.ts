import browser from "webextension-polyfill";
import type { RecentJob } from "@/shared/messages";

// Last-N completed/in-flight jobs, persisted to chrome.storage.local
// so the popup can show recent activity even after the service worker
// has been recycled. Capped so the row stays well under the 5MB
// per-key limit (a job entry is ~200 bytes, 20 rows is < 5KB).

const KEY = "recent_jobs";
const MAX = 20;

export async function listRecentJobs(): Promise<RecentJob[]> {
  const stored = await browser.storage.local.get(KEY);
  const value = stored[KEY];
  return Array.isArray(value) ? (value as RecentJob[]) : [];
}

export async function upsertRecentJob(job: RecentJob): Promise<void> {
  const existing = await listRecentJobs();
  const filtered = existing.filter((j) => j.id !== job.id);
  filtered.unshift(job);
  await browser.storage.local.set({ [KEY]: filtered.slice(0, MAX) });
}
