/** Storage and JSON imports retain ISO dates, including partial historical dates. */
export function formatDate(value: string): string {
  if (!value) return '';
  const parts = value.split('-');
  return parts.length === 3
    ? `${parts[2]}/${parts[1]}/${parts[0]}`
    : parts.length === 2
      ? `${parts[1]}/${parts[0]}`
      : value;
}
export function parseDateInput(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (/^\d{4}$/.test(trimmed)) return trimmed;
  const full = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  const month = trimmed.match(/^(\d{2})\/(\d{4})$/);
  if (!full && !month) return null;
  const year = Number(full ? full[3] : month![2]),
    m = Number(full ? full[2] : month![1]),
    day = full ? Number(full[1]) : null;
  const calendar = new Date(0);
  calendar.setUTCFullYear(year, m, 0);
  if (year < 1 || m < 1 || m > 12 || (day !== null && (day < 1 || day > calendar.getUTCDate())))
    return null;
  return full ? `${full[3]}-${full[2]}-${full[1]}` : `${month![2]}-${month![1]}`;
}
/** Display partial dates without inventing an unknown day or month. */
export function formatDisplayDate(value: string, locale = 'id'): string {
  if (!value) return '';
  if (/^\d{4}$/.test(value)) return value;
  const parts = value.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/);
  if (!parts) return '';
  const date = new Date(0);
  date.setUTCFullYear(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3] || 1));
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'id-ID', {
    year: 'numeric',
    month: 'long',
    ...(parts[3] ? { day: 'numeric' as const } : {}),
    timeZone: 'UTC',
  }).format(date);
}
export function formatTimestamp(value: string, locale = 'id'): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}
