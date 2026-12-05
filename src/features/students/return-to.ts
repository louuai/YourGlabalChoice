/**
 * RETURNING TO A FILTERED LIST
 *
 * Opening a student from `/admin/students?agency=…&stage=…&page=3` and coming
 * back should land on that same page, not on an unfiltered first page. The
 * list state lives in the URL, so the way to carry it is to pass it along —
 * `?back=<encoded query>` on the detail link, read back on the way out.
 *
 * WHY THIS IS SANITISED RATHER THAN TRUSTED
 *
 * `back` arrives from the address bar, which means a crafted link could put
 * anything in it — including `//evil.example` or a full URL. Reflecting that
 * into an anchor would be an open redirect, and a convincing one, because the
 * link would sit on a real admin page under a real "back to students" label.
 *
 * So the value is never used as a path. It is parsed as a query string, and
 * only keys this application actually filters on are copied out; everything
 * else is dropped. The path itself is always supplied by the caller from
 * `routes`, never by the URL. The worst a forged `back` can achieve is an odd
 * but harmless filter combination on a page the admin may already visit.
 */

/** Query keys the CRM list screens understand. Anything else is discarded. */
const ALLOWED_KEYS = new Set(['q', 'source', 'agency', 'stage', 'status', 'kind', 'page']);

/** Caps: a filter value has no business being long, and `page` is a number. */
const MAX_VALUE_LENGTH = 100;

/**
 * Serialises the current list filters for a row link.
 * Returns an empty string when there is nothing worth preserving.
 */
export function encodeReturnTo(
  params: Record<string, string | string[] | undefined>,
): string {
  const out = new URLSearchParams();

  for (const key of ALLOWED_KEYS) {
    const raw = params[key];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (typeof value !== 'string' || value.length === 0) continue;
    out.set(key, value.slice(0, MAX_VALUE_LENGTH));
  }

  return out.toString();
}

/**
 * Rebuilds a safe href from a caller-supplied base path and an untrusted
 * `back` value. The base always wins; `back` may only contribute known keys.
 */
export function decodeReturnTo(
  basePath: string,
  back: string | string[] | undefined,
): string {
  const raw = Array.isArray(back) ? back[0] : back;
  if (!raw) return basePath;

  // Parsing as a query string is what makes this safe: `//evil.example` and
  // `https://evil.example` are not query strings, so they yield no allowed
  // keys and the base path is returned untouched.
  const parsed = new URLSearchParams(raw);
  const out = new URLSearchParams();

  for (const [key, value] of parsed.entries()) {
    if (!ALLOWED_KEYS.has(key) || value.length === 0) continue;
    out.set(key, value.slice(0, MAX_VALUE_LENGTH));
  }

  const query = out.toString();
  return query ? `${basePath}?${query}` : basePath;
}
