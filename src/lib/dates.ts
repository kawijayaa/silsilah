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

/** Today's ISO date for the family (WIB, UTC+7), whatever time zone the machine runs in. */
export const todayInJakarta = (now = new Date()) =>
  new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10);
/** Completed years, bounded rather than guessed when historical dates are partial. */
export function memberAge(
  dob: string,
  deceased = false,
  dod = '',
  today = new Date(),
): { min: number; max: number } | null {
  const bounds = (value: string): [Date, Date] | null => {
    if (!/^\d{4}(?:-\d{2})?(?:-\d{2})?$/.test(value) || parseDateInput(formatDate(value)) !== value)
      return null;
    const [year, month, day] = value.split('-').map(Number);
    if (year < 1) return null;
    const first = new Date(0),
      last = new Date(0);
    first.setUTCFullYear(year, month ? month - 1 : 0, day || 1);
    last.setUTCFullYear(year, month || 12, 0);
    if (day) last.setUTCFullYear(year, month - 1, day);
    return [first, last];
  };
  const birth = bounds(dob);
  const current = new Date(todayInJakarta(today));
  const end = deceased ? bounds(dod) : [current, current];
  if (!birth || !end || birth[0] > end[1]) return null;
  const years = (start: Date, finish: Date) =>
    finish.getUTCFullYear() -
    start.getUTCFullYear() -
    Number(
      finish.getUTCMonth() < start.getUTCMonth() ||
        (finish.getUTCMonth() === start.getUTCMonth() && finish.getUTCDate() < start.getUTCDate()),
    );
  return { min: Math.max(0, years(birth[1], end[0])), max: years(birth[0], end[1]) };
}
