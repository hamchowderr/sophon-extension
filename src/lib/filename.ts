// Sanitize a name before handing it to chrome.downloads.download.
//
// The download filename is derived from the source URL's last path
// segment (decodeURIComponent'd), so it can contain path separators,
// "..", null bytes, or Windows-reserved device names. chrome.downloads
// does its own sanitization and rejects absolute paths / "../", but we
// don't rely on that — strip anything dangerous to a flat basename here.

const RESERVED_WIN = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;

export function sanitizeDownloadName(name: string): string {
  // Take the basename: drop everything up to and including the last
  // path separator (handles both "/" and "\", and therefore "..").
  let base = name.split(/[\\/]/).pop() ?? "";
  // Remove null bytes and control chars, plus characters illegal in
  // filenames on common filesystems.
  // eslint-disable-next-line no-control-regex
  base = base.replace(/[\x00-\x1f<>:"|?*]/g, "");
  // Collapse leading dots so a name can't become "..mp4" / hidden-file.
  base = base.replace(/^\.+/, "");
  // Windows reserved device names → prefix to neutralize.
  if (RESERVED_WIN.test(base)) base = `_${base}`;
  base = base.trim();
  return base.length > 0 ? base : "video.mp4";
}
