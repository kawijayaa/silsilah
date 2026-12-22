import type { Locale } from './i18n';
import { kinshipTerm } from './kinship-terms';
import type { RelationAnswer, RelationHop, RelationRole } from './types';

type Named = { id: string; name: string };

/** English words for someone who can only be one person, which take "the". */
const only =
  /^(father|mother|husband|wife|partner|former partner|father-in-law|mother-in-law|guardian)$/;

/** The label as it reads inside a sentence: "paman", "leluhur", "second cousin". */
export function relationPhrase(role: RelationRole, locale: Locale) {
  if (role.label === 'Pasangan' || role.label === 'Mantan pasangan') {
    const former = role.label !== 'Pasangan';
    const word =
      role.gender === 'male'
        ? { id: 'suami', en: 'husband' }
        : role.gender === 'female'
          ? { id: 'istri', en: 'wife' }
          : { id: 'pasangan', en: 'partner' };
    return locale === 'en'
      ? (former ? 'former ' : '') + word.en
      : (former ? 'mantan ' : '') + word.id;
  }
  // How many generations away is shown by the drawing, and would bury the names here.
  const term = kinshipTerm(role.label, role, locale)
    .replace(/ \([^)]*\)/g, '')
    .replace(/,.*$/, '')
    .replace(/ \d+ (generasi|generations).*$/, '')
    .replace(/^Cousin of degree \d+$/, 'distant cousin')
    .replace(/^Sepupu tingkat \d+$/, 'sepupu jauh');
  return term.charAt(0).toLocaleLowerCase() + term.slice(1);
}
const article = (phrase: string) =>
  `${only.test(phrase) ? 'the' : /^[aeiou]/.test(phrase) ? 'an' : 'a'} ${phrase}`;

/**
 * Plain sentences for how `b` is related to `a`, e.g. "Darma adalah leluhur dari Dewi,
 * ipar Anda." Each sentence names at most two others, so longer routes take several.
 */
export function relationSentences(
  hops: RelationHop[],
  a: Named,
  self: string | undefined,
  locale: Locale,
): string[] {
  const en = locale === 'en';
  const names = new Map([[a.id, a.name], ...hops.map((hop) => [hop.to, hop.name] as const)]);
  const possessed = (phrase: string, owner: string) =>
    owner === self
      ? en
        ? `your ${phrase}`
        : `${phrase} Anda`
      : en
        ? `${names.get(owner)}’s ${phrase}`
        : `${phrase} ${names.get(owner)}`;
  const is = (id: string) =>
    id === self ? (en ? 'You are' : 'Anda adalah') : `${names.get(id)} ${en ? 'is' : 'adalah'}`;
  const phrase = (hop: RelationHop) => relationPhrase(hop, locale);
  if (hops.length === 1) return [`${is(hops[0].to)} ${possessed(phrase(hops[0]), hops[0].from)}.`];
  return hops
    .slice(1)
    .reverse()
    .map((hop, i, all) => {
      const owner = hop.from === self ? (en ? 'you' : 'Anda') : names.get(hop.from);
      const start = `${is(hop.to)} ${en ? `${article(phrase(hop))} of` : `${phrase(hop)} dari`} ${owner}`;
      return i === all.length - 1
        ? `${start}, ${possessed(phrase(hops[0]), hops[0].from)}.`
        : `${start}.`;
    });
}

/** "Paman Siti", with what the short word leaves out beside it: "adik ayah". */
export function relationTitle(role: RelationRole, owner: string | null, locale: Locale) {
  const phrase = relationPhrase(role, locale);
  const words =
    locale === 'en' ? `${owner ? `${owner}’s` : 'your'} ${phrase}` : `${phrase} ${owner || 'Anda'}`;
  const full = kinshipTerm(role.label, role, locale);
  const detail = full.toLocaleLowerCase().startsWith(phrase)
    ? full
        .slice(phrase.length)
        .replace(/^[\s,]+/, '')
        .replace(/^\((.*)\)$/, '$1')
    : '';
  return { title: words.charAt(0).toLocaleUpperCase() + words.slice(1), detail };
}

/** "Sebaliknya, Anda adalah keponakan Budi.", unless both are the same to each other. */
export function reverseSentence(
  answer: RelationAnswer,
  a: Named,
  b: Named,
  self: string | undefined,
  locale: Locale,
) {
  if (!answer.reverse || !answer.hops.length) return null;
  const same =
    relationPhrase(answer.reverse, locale).replace(/ (laki-laki|perempuan)$/, '') ===
    relationPhrase(answer.hops[0], locale).replace(/ (laki-laki|perempuan)$/, '');
  if (same) return null;
  const [sentence] = relationSentences(
    [{ ...answer.reverse, from: b.id, to: a.id, name: a.name }],
    b,
    self,
    locale,
  );
  return locale === 'en'
    ? `In turn, ${sentence.replace(/^You /, 'you ')}`
    : `Sebaliknya, ${sentence}`;
}
