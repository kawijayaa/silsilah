import type { Family, Person } from './types';

/**
 * Turns names typed in capitals into ordinary capitalisation: "BUDI SANTOSO, S.PD" becomes
 * "Budi Santoso, S.Pd". Anything already in mixed case is left exactly as its owner wrote it.
 */

/** Consonant-only words are initials and stay in capitals, except these abbreviations. */
const abbreviations = new Set([
  'DR',
  'DRS',
  'HJ',
  'KN',
  'LC',
  'MD',
  'MHD',
  'NG',
  'PD',
  'PH',
  'ST',
  'TH',
  'TN',
]);
/** Written in capitals although they contain a vowel. */
const degrees = new Set(['MA', 'MBA', 'SE', 'SIP']);
const numerals = new Set(['II', 'III', 'IV', 'VI', 'VII', 'VIII', 'IX']);
const particles = new Set(['BIN', 'BINTI']);
const letters = /\p{L}[\p{L}\p{M}]*(?:['’`]\p{L}[\p{L}\p{M}]*)*/gu;
const isCapitals = (text: string) => text === text.toUpperCase() && text !== text.toLowerCase();

/** Titles, degrees and particles keep their own style, so they do not count as shouting. */
const nameWords = (text: string) =>
  text
    .split(',')[0]
    .split(/\s+/)
    .filter(
      (word) => !word.includes('.') && !/^(?:h|hj|dr|drs|dra|ir|prof|kh|bin|binti)$/i.test(word),
    )
    .join(' ');

function capitalise(part: string) {
  const [first, ...rest] = part;
  const lower = rest.join('').toLowerCase();
  // O'Brien and D'Angelo, but Nur'aini and Ma'ruf.
  return /^[OD]['’`]/.test(part)
    ? first + lower[0] + lower.slice(1, 2).toUpperCase() + lower.slice(2)
    : first + lower;
}

export function tidyName(value: string) {
  const text = value.trim();
  const core = nameWords(text);
  if (!isCapitals(/\p{L}/u.test(core) ? core : text)) return text;
  // One or two letters on their own, such as "AJ", are most likely initials.
  if ((text.match(/\p{L}/gu) || []).length <= 2) return text;
  let afterComma = false;
  return text
    .split(/\s+/)
    .map((word, index, words) => {
      const degree = afterComma;
      afterComma ||= word.includes(',');
      return word.replace(letters, (part, offset: number) => {
        if (part.length === 1 || !isCapitals(part)) return part;
        const before = word[offset - 1];
        if (particles.has(part) && index > 0) return part.toLowerCase();
        if (numerals.has(part) && index > 0) return part;
        if (degree && (degrees.has(part) || part === 'ST')) return part;
        // S.IP and S.ST; and "KH." or "RA" in front of a name.
        if (before === '.' && (part === 'IP' || part === 'ST')) return part;
        if (part === 'RA' && index === 0 && words.length > 1) return part;
        if (!/[AEIOUY]/.test(part.normalize('NFD')) && !abbreviations.has(part)) return part;
        return capitalise(part);
      });
    })
    .join(' ');
}

type Names = Pick<Person, 'name' | 'nickname' | 'nicknames'>;

/** The name fields that would change; empty when they are fine as they are. */
export function tidiedNames(person: Partial<Names>): Partial<Names> {
  const changes: Partial<Names> = {};
  for (const key of ['name', 'nickname'] as const) {
    const value = person[key];
    if (value && tidyName(value) !== value) changes[key] = tidyName(value);
  }
  if (person.nicknames) {
    const nicknames = [...new Set(person.nicknames.map(tidyName))];
    if (JSON.stringify(nicknames) !== JSON.stringify(person.nicknames))
      changes.nicknames = nicknames;
  }
  return changes;
}

/** Tidies every recorded name, archived members included. Returns how many members changed. */
export function tidyFamilyNames(f: Family) {
  let changed = 0;
  for (const person of f.people) {
    const changes = tidiedNames(person);
    if (!Object.keys(changes).length) continue;
    Object.assign(person, changes, { version: person.version + 1 });
    changed++;
  }
  // A waiting request remembers the old spelling, and would otherwise look out of date.
  for (const request of f.profileRequests || [])
    if (request.status === 'pending') {
      Object.assign(request.before, tidiedNames(request.before));
      Object.assign(request.changes, tidiedNames(request.changes));
    }
  return changed;
}

/**
 * Someone who only corrects their job should not also be proposing a new spelling of a name
 * recorded in capitals: names sent back untouched keep the recorded form.
 */
export function keepUntouchedNames(input: Names, sent: unknown, recorded: Person) {
  const raw = (sent || {}) as Partial<Names>;
  if (raw.name === recorded.name) input.name = recorded.name;
  if (raw.nickname === recorded.nickname) input.nickname = recorded.nickname;
  if (JSON.stringify(raw.nicknames) === JSON.stringify(recorded.nicknames))
    input.nicknames = recorded.nicknames;
}
