// Safe "return to" paths. Used for every `next` value that comes from a
// query string or a form, so a link such as /login?next=/\evil.site can never send the visitor to
// another site. Pure, usable on the server and in the browser.

const BASE = "http://homebite.invalid";

/**
 * Returns `value` when it is a path inside this site, otherwise `fallback`.
 * Rejected: anything not starting with one "/", "//" (another host), a backslash (browsers read
 * "/\" as "//"), control characters (tab, newline) and anything that resolves to another origin.
 * The result is normalised (for example "/a/../b" becomes "/b").
 */
export function safeLocalPath(value: string | null | undefined, fallback: string): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 2000) return fallback;
  if (!value.startsWith("/") || value.startsWith("//")) return fallback;
  if (value.includes("\\")) return fallback;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(value)) return fallback;
  let parsed: URL;
  try {
    parsed = new URL(value, BASE);
  } catch {
    return fallback;
  }
  if (parsed.origin !== BASE) return fallback;
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}
