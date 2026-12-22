import { translate, type Locale } from './i18n';
import type { Gender, Seniority } from './types';

/**
 * How a relationship label is worded for the reader. The server always returns the same
 * neutral label (`Paman`, `Saudara kandung`) plus who is older, and only this layer turns
 * it into "Kakak kandung".
 */
export type KinshipDetail = {
  /** Of the person the label describes. */
  gender?: Gender;
  seniority?: Seniority;
  /** Gender of the parent an aunt or uncle is related through. */
  via?: Gender;
};
const ADOPTED = ' (melalui adopsi)';
const siblings = new Set([
  'Saudara kandung',
  'Saudara seayah / seibu',
  'Saudara angkat',
  'Saudara (data orang tua belum lengkap)',
  'Saudara (jenis hubungan belum dicatat)',
  'Saudara tiri laki-laki',
  'Saudara tiri perempuan',
  'Saudara tiri',
]);
const siblingsInLaw = new Set(['Ipar laki-laki', 'Ipar perempuan', 'Ipar']);
const parentSiblings = new Set(['Paman', 'Bibi', 'Saudara orang tua']);

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
function standard(label: string, { seniority, via }: KinshipDetail, locale: Locale) {
  const plain = translate(label, locale);
  if (!seniority) return plain;
  const older = seniority === 'older';
  if (siblings.has(label))
    return locale === 'en'
      ? `${older ? 'Older' : 'Younger'} ${lowerFirst(plain)}`
      : label.replace(/^Saudara/, older ? 'Kakak' : 'Adik');
  // "Kakak ipar" follows the sibling or spouse it comes through, which English has no word for.
  if (siblingsInLaw.has(label)) return locale === 'en' ? plain : older ? 'Kakak ipar' : 'Adik ipar';
  if (parentSiblings.has(label)) {
    const link =
      locale === 'en'
        ? `${via === 'male' ? 'father’s' : via === 'female' ? 'mother’s' : 'parent’s'} ${older ? 'older' : 'younger'} sibling`
        : `${older ? 'kakak' : 'adik'} ${via === 'male' ? 'ayah' : via === 'female' ? 'ibu' : 'orang tua'}`;
    return label === 'Saudara orang tua'
      ? link.charAt(0).toUpperCase() + link.slice(1)
      : `${plain} (${link})`;
  }
  return plain;
}
/** The label to show for a relationship, in the reader's language. */
export function kinshipTerm(
  label: string,
  detail: KinshipDetail = {},
  locale: Locale = 'id',
): string {
  const adopted = label.endsWith(ADOPTED);
  const base = adopted ? label.slice(0, -ADOPTED.length) : label;
  const text = standard(base, detail, locale);
  return adopted ? text + (locale === 'en' ? ' (through adoption)' : ADOPTED) : text;
}
