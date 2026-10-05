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
export function formatTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;
}
