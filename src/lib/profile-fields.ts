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
        (b.startYear || '').localeCompare(a.startYear || '') ||
        (b.endYear || '').localeCompare(a.endYear || ''),
    );
}
export function educationYears(e: Education) {
  return e.startYear ? `${e.startYear}–${e.endYear || '…'}` : e.years || '';
}
export function normalizePerson(person: Person): Person {
  return {
    ...person,
    branchIds: [...new Set(person.branchIds || [])],
    dod: person.deceased ? person.dod || '' : '',
    nicknames: [...new Set([...(person.nicknames || []), person.nickname].filter(Boolean))],
    email: person.email || '',
    phone: person.phone || '',
    socialLinks: person.socialLinks || [],
    education: sortEducation(person.education),
  };
}
