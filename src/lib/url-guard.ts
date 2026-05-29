// Guard for user-influenced URLs the service worker fetches (the source
// video URL and any HLS segment URLs derived from it).
//
// The SW holds host_permissions:<all_urls>, so a fetch can reach the
// user's intranet, loopback, or cloud-metadata endpoints — origins the
// page that surfaced the URL might not itself be able to reach. The
// compress flow is user-initiated, so this isn't classic server SSRF,
// but a user can still be steered into compressing an internal URL
// (e.g. a "video" link that's really http://169.254.169.254/...). Block
// the obvious private/loopback/link-local/metadata targets and refuse
// non-http(s) schemes before fetching.
//
// Limitation: this is a hostname/IP-literal check, not a DNS resolution.
// A hostname that resolves to a private IP (DNS rebinding) is not caught
// here — defending against that needs resolve-then-pin, which isn't
// available in the extension fetch path. Documented as accepted risk.

const PRIVATE_IPV4 =
  /^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

export function assertFetchableUrl(rawUrl: string): void {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error(`source_url_unparseable: ${rawUrl}`);
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error(`source_url_scheme_blocked: ${url.protocol}`);
  }

  const host = url.hostname.toLowerCase();

  // Loopback / unspecified / *.local / metadata hostnames.
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host === "metadata.google.internal"
  ) {
    throw new Error(`source_url_internal_host_blocked: ${host}`);
  }

  // IPv4 literals in the private / loopback / link-local ranges.
  if (PRIVATE_IPV4.test(host)) {
    throw new Error(`source_url_private_ip_blocked: ${host}`);
  }

  // IPv6 loopback / link-local / unique-local (bracketed in URLs, so
  // hostname is the inner address).
  if (
    host === "::1" ||
    host === "::" ||
    host.startsWith("fe80:") ||
    host.startsWith("fc") ||
    host.startsWith("fd")
  ) {
    throw new Error(`source_url_private_ip_blocked: ${host}`);
  }
}
