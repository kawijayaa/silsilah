import type { Gender } from './types';
import type { Locale } from './i18n';

const gendered: Record<string, Partial<Record<Gender, string>>> = {
  'orang tua': { male: 'ayah', female: 'ibu' },
  anak: { male: 'anak laki-laki', female: 'anak perempuan' },
  pasangan: { male: 'suami', female: 'istri' },
  'mantan pasangan': { male: 'mantan suami', female: 'mantan istri' },
};
const english: Record<string, string> = {
  ayah: 'father',
  ibu: 'mother',
  'orang tua': 'parent',
  'anak laki-laki': 'son',
  'anak perempuan': 'daughter',
  anak: 'child',
  suami: 'husband',
  istri: 'wife',
  pasangan: 'partner',
  'mantan suami': 'former husband',
  'mantan istri': 'former wife',
  'mantan pasangan': 'former partner',
  wali: 'guardian',
  'anak asuh': 'ward',
};

/** How the next member on a path relates to the previous one, by gender. */
export function stepTerm(step: string, gender: Gender, locale: Locale = 'id') {
  const term = gendered[step]?.[gender] || step;
  return locale === 'en' ? english[term] || term : term;
}

/** One plain sentence per step, e.g. "Hasan adalah ayah Siti." */
export function explainPath(
  people: { name: string; gender: Gender }[],
  steps: string[],
  locale: Locale = 'id',
): { subject: string; link: string; object: string }[] {
  return steps.slice(0, people.length - 1).map((step, index) => {
    const term = stepTerm(step, people[index + 1].gender, locale);
    return {
      subject: people[index + 1].name,
      link: locale === 'en' ? `is the ${term} of` : `adalah ${term}`,
      object: people[index].name,
    };
  });
}
