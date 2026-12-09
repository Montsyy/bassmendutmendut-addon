const ALLOWED_TIDAL_CDN_HOST_RE =
  /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.audio\.tidal\.com$/i;

/**
 * Validates that a DASH segment URL points strictly to an HTTPS Tidal audio CDN host
 * without embedded credentials or non-standard ports (SSRF defense).
 */
export function isAllowedTidalCdnUrl(rawUrl: string): URL | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password) return null;
  if (parsed.port && parsed.port !== "443") return null;
  if (!ALLOWED_TIDAL_CDN_HOST_RE.test(parsed.hostname)) return null;

  return parsed;
}
