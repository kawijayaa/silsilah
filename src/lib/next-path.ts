const BASE = 'http://internal.invalid';
/** A path on this site to open after signing in, or '' when the value is unsafe. */
export function safeNextPath(value: unknown): string {
  if (typeof value !== 'string' || value.length > 2000) return '';
  if (!value.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u001f\u007f]/.test(value))
    return '';
  try {
    const url = new URL(value, BASE);
    if (url.origin !== BASE || url.pathname.startsWith('//')) return '';
    if (/^\/(api|masuk|_next)(\/|$)/i.test(decodeURIComponent(url.pathname))) return '';
    return url.pathname + url.search;
  } catch {
    return '';
  }
}
/** Sign-in URL that returns to `path` afterwards. */
export function signInPath(path: string, step: '/masuk' | '/masuk/siapa' = '/masuk') {
  const next = safeNextPath(path);
  return next && next !== '/' ? `${step}?lanjut=${encodeURIComponent(next)}` : step;
}
