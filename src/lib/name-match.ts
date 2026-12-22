import type { Family, Gender, Person } from './types';

/** Honorifics and degrees that people write before a name, or leave out. */
const titles = new Set(
  (
    'h hj haji hajjah kh kiai kyai ki nyi nyai ust ustad ustadz ustadzah prof dr dra drs drg ir ' +
    'r rr ra rm raden tn ny sdr sdri bapak pak bpk ibu bu mbah eyang opa oma om tante alm almh'
  ).split(' '),
);
/** Spellings that Indonesian names commonly swap: old spelling, Arabic and silent letters. */
const sounds: [RegExp, string][] = [
  [/oe/g, 'u'],
  [/dj/g, 'j'],
  [/tj/g, 'c'],
  [/[ck]h/g, 'h'],
  [/[sz]h|sy/g, 's'],
  [/ph|[fv]/g, 'p'],
  [/th/g, 't'],
  [/dh/g, 'd'],
  [/ae/g, 'ai'],
  [/ck|q/g, 'k'],
  [/z/g, 'j'],
  [/y/g, 'i'],
  [/(.)\1+/g, '$1'],
  [/(?<=.{2})h$/, ''],
];
function sound(word: string) {
  // Muhammad, Mohamad, Moch. and M. are one name written many ways.
  if (/^(m|muh|moh|moch|much|m[ou](ch|h)am+[ae]d)$/.test(word)) return 'muhamad';
  if (word === 'abd') return 'abdul';
  return sounds.reduce((text, [pattern, value]) => text.replace(pattern, value), word);
}
/** The words of a name as they sound, without titles, degrees or punctuation. */
export function nameWords(name: string) {
  const words = name
    // "Budi Santoso, S.Pd." carries only degrees after the comma.
    .replace(/,.*$/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’`]/g, '')
    .toLocaleLowerCase('id-ID')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  while (words.length > 1 && titles.has(words[0])) words.shift();
  return words.map(sound);
}
/** One letter added, dropped, changed or swapped, in words long enough to be sure. */
function near(a: string, b: string) {
  if (a === b) return true;
  // Numbers are never misspellings of each other.
  if (/\d/.test(a + b)) return false;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1 || a[0] !== b[0])
    return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  const [x, y] = [a.slice(start), b.slice(start)];
  return (
    x.slice(1) === y.slice(1) ||
    x.slice(1) === y ||
    x === y.slice(1) ||
    (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2))
  );
}
/** 3 the same name, 2 one name inside the other, 1 a lone name inside a longer one, 0 different. */
export function nameSimilarity(a: string, b: string) {
  const [short, long] = [nameWords(a), nameWords(b)].sort((x, y) => x.length - y.length);
  if (!short.length) return 0;
  const left = [...long];
  for (const word of short) {
    let index = left.indexOf(word);
    if (index < 0) index = left.findIndex((other) => near(word, other));
    if (index < 0) return 0;
    left.splice(index, 1);
  }
  return left.length ? (short.length > 1 ? 2 : 1) : 3;
}

export type Entered = { name: string; dob?: string; dobApprox?: boolean; gender?: Gender };
export type MemberMatch = { person: Person; parents: string[]; partners: string[] };

/** Existing members who may be the person being entered, likeliest first. */
export function findMatches(
  family: Pick<Family, 'people' | 'parents' | 'partners'>,
  entered: Entered,
  exclude: string[] = [],
  limit = 5,
): MemberMatch[] {
  const year = Number(entered.dob?.slice(0, 4)) || 0;
  const active = new Map(family.people.filter((p) => !p.archived).map((p) => [p.id, p]));
  const scored: { person: Person; score: number }[] = [];
  for (const person of active.values()) {
    if (exclude.includes(person.id)) continue;
    if (
      entered.gender &&
      entered.gender !== 'unknown' &&
      person.gender !== 'unknown' &&
      entered.gender !== person.gender
    )
      continue;
    const similar = nameSimilarity(entered.name, person.name);
    if (!similar) continue;
    const other = Number(person.dob.slice(0, 4)) || 0;
    const gap = year && other ? Math.abs(year - other) : null;
    if (gap !== null && gap > (entered.dobApprox || person.dobApprox ? 5 : 2)) continue;
    // "Siti" alone says too little, unless the year of birth agrees.
    if (similar === 1 && gap !== 0) continue;
    scored.push({ person, score: similar * 10 - (gap ?? 3) });
  }
  const names = (ids: string[]) =>
    [...new Set(ids)].flatMap((id) => (active.has(id) ? [active.get(id)!.name] : []));
  return scored
    .sort((a, b) => b.score - a.score || a.person.id.localeCompare(b.person.id))
    .slice(0, limit)
    .map(({ person }) => ({
      person,
      parents: names(
        family.parents
          .filter((link) => link.child === person.id && link.type !== 'guardian')
          .map((link) => link.parent),
      ),
      partners: names(
        family.partners.flatMap((link) =>
          link.a === person.id ? [link.b] : link.b === person.id ? [link.a] : [],
        ),
      ),
    }));
}
