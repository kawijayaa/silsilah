import { english } from './translations';
export type Locale = 'id' | 'en';
// An unnamed route belongs in the connection trail, not in a relationship badge.
export function namedRelationshipLabel(label: string): string | null {
  return label.trim() && !label.includes('→') ? label : null;
}
export function formatFamilyName(name: string, locale: Locale): string {
  return locale === 'en' ? `${name} Family` : `Keluarga ${name}`;
}
const patterns = Object.entries(english)
  .filter(([key]) => /\{\d+\}/.test(key))
  .sort(([a], [b]) => b.replace(/\{\d+\}/g, '').length - a.replace(/\{\d+\}/g, '').length)
  .map(([key, value]) => ({
    regex: new RegExp(
      '^' +
        key
          .split(/\{\d+\}/)
          .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
          .join('(.+?)') +
        '$',
    ),
    value,
  }));
export function translate(text: string, locale: Locale): string {
  if (locale === 'id') return text;
  if (english[text]) return english[text];
  // Relation qualifiers are composed separately so names and profile content are never translated.
  if (text.includes(' → '))
    return text
      .split(' → ')
      .map((s) => translate(s, locale))
      .join(' → ');
  const adoption = ' (melalui adopsi)';
  if (text.endsWith(adoption))
    return translate(text.slice(0, -adoption.length), locale) + ' (through adoption)';
  const record = text.match(/^(Anggota|Cabang|Hubungan|Hubungan pasangan) ke-(\d+): (.+)$/);
  if (record)
    return `${translate(`${record[1]} ke-${record[2]}`, locale)}: ${translate(record[3], locale)}`;
  const cousin = text.match(/^(Sepupu .+), berbeda (\d+) generasi$/);
  if (cousin) return `${translate(cousin[1], locale)}, ${cousin[2]} generations removed`;
  for (const { regex, value } of patterns) {
    const match = text.match(regex);
    if (match) return value.replace(/\{(\d+)\}/g, (_, index) => match[Number(index) + 1]);
  }
  return text;
}
