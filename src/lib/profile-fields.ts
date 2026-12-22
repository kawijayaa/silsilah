import type { Education, Person } from './types';
export const educationLevels = [
  'SD',
  'SMP',
  'SMA',
  'SMK',
  'D1',
  'D2',
  'D3',
  'D4',
  'S1',
  'S2',
  'S3',
  'Lainnya',
] as const;
export function normalizeEducation(e: Education): Education {
  const years = e.years?.match(/(\d{4})(?:\s*[-–/]\s*(\d{4}))?/);
  const level =
    e.level ||
    e.qualification.match(/\b(S[123]|D[1234]|SMA|SMK|SMP|SD)\b/i)?.[0]?.toUpperCase() ||
    '';
  return {
    ...e,
    level,
    startYear: e.startYear ?? years?.[1] ?? '',
    endYear: e.endYear ?? years?.[2] ?? '',
    years: e.years || '',
  };
}
export function sortEducation(education: Education[]) {
  return education
    .map(normalizeEducation)
    .sort(
      (a, b) =>
        (b.startYear || b.endYear || '').localeCompare(a.startYear || a.endYear || '') ||
        (b.endYear || '').localeCompare(a.endYear || ''),
    );
}
export function educationYears(e: Education) {
  if (!e.startYear && !e.endYear) return e.years || '';
  return `${e.startYear || '…'}–${e.endYear || '…'}`;
}
export function normalizePerson(person: Person): Person {
  return {
    ...person,
    branchIds: [...new Set(person.branchIds || [])],
    birthOrder: person.birthOrder ?? null,
    dod: person.deceased ? person.dod || '' : '',
    dobApprox: !!person.dob && !!person.dobApprox,
    dodApprox: person.deceased && !!person.dod && !!person.dodApprox,
    birthplace: person.birthplace || '',
    burialPlace: person.deceased ? person.burialPlace || '' : '',
    contactsPrivate: !!person.contactsPrivate,
    nicknames: [...new Set([...(person.nicknames || []), person.nickname].filter(Boolean))],
    email: person.email || '',
    phone: person.phone || '',
    socialLinks: person.socialLinks || [],
    education: sortEducation(person.education),
  };
}
/** Digits for wa.me, which needs a country code; numbers starting with 0 are Indonesian. */
export function whatsappNumber(phone: string) {
  const digits = phone.replace(/[^0-9]/g, '');
  if (phone.trim().startsWith('+')) return digits;
  if (digits.startsWith('00')) return digits.slice(2);
  return digits.startsWith('0') ? `62${digits.slice(1)}` : digits;
}
