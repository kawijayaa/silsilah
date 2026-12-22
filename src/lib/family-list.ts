import { birthSequence } from './birth-order';
import { namedRelationshipLabel } from './i18n';
import type { GraphPerson, GraphResult } from './types';

export type FamilyListOrder = 'closeness' | 'name';
export type FamilyListSection = { id: string; title: string; people: GraphPerson[] };

/**
 * Everyday family words, nearest first. The first match wins, so the narrower
 * wording ("Kakek mertua") stands before the wider one ("Kakek").
 */
const groups: { id: string; title: string; matches: RegExp }[] = [
  {
    id: 'inti',
    title: 'Keluarga inti',
    matches:
      /^(Orang acuan|(Mantan )?[Pp]asangan|Ayah|Ibu|Orang tua|Putra|Putri|Anak|Wali|Saudara)( (kandung|tiri|angkat|asuh|seayah|\().*)?$/,
  },
  {
    id: 'cucu',
    title: 'Cucu & cicit',
    matches: /^(Cucu(?! sepupu)|Cicit|Keturunan \d|(Suami|Istri|Pasangan) cucu)/,
  },
  {
    id: 'ipar',
    title: 'Mertua, menantu & ipar',
    matches: /mertua|^(Mertua|Menantu|Ipar|Sesama ipar|Besan)/,
  },
  { id: 'kakek', title: 'Kakek & nenek', matches: /^(Kakek|Nenek|Orang tua dari orang tua)/ },
  { id: 'paman', title: 'Paman & bibi', matches: /^(Paman|Bibi|Saudara (orang tua|kakek))/ },
  {
    id: 'keponakan',
    title: 'Keponakan & anaknya',
    matches: /^(Keponakan|Anak keponakan|Keturunan saudara)/,
  },
  {
    id: 'sepupu',
    title: 'Sepupu',
    matches: /^(Sepupu (pertama|ipar|orang tua|kakek)|(Anak|Cucu) sepupu)/,
  },
  { id: 'sepupu-kedua', title: 'Sepupu tingkat kedua', matches: /^Sepupu kedua/ },
  { id: 'sepupu-jauh', title: 'Sepupu jauh', matches: /^Sepupu/ },
  { id: 'leluhur', title: 'Leluhur', matches: /^(Buyut|Leluhur|Saudara leluhur)/ },
];
/** The order of sections on the page; the list above is ordered for matching. */
const sectionOrder = [
  'inti',
  'cucu',
  'kakek',
  'paman',
  'sepupu',
  'keponakan',
  'ipar',
  'sepupu-kedua',
  'sepupu-jauh',
  'leluhur',
];
export const relativeGroup = (label: string) =>
  namedRelationshipLabel(label) ? groups.find((group) => group.matches.test(label))?.id : undefined;

/** Within the closest family: partner, parents, siblings, then children. */
const closest = [
  /^Orang acuan/,
  /^Pasangan/,
  /^(Ayah|Ibu|Orang tua|Wali)/,
  /^Saudara/,
  /^(Put|Anak)/,
];
const closestRank = (label: string) => {
  const rank = closest.findIndex((pattern) => pattern.test(label));
  return rank < 0 ? closest.length : rank;
};

/** Relatives without a common name for the relationship, by generation instead. */
const distant = [
  { id: 'lain-segenerasi', title: 'Kerabat lain, segenerasi {0}', from: 0, to: 0 },
  { id: 'lain-orang-tua', title: 'Kerabat lain, generasi orang tua {0}', from: 1, to: 1 },
  { id: 'lain-kakek', title: 'Kerabat lain, generasi kakek & nenek {0}', from: 2, to: 2 },
  { id: 'lain-leluhur', title: 'Kerabat lain, generasi leluhur {0}', from: 3, to: Infinity },
  { id: 'lain-anak', title: 'Kerabat lain, generasi anak {0}', from: -1, to: -1 },
  { id: 'lain-cucu', title: 'Kerabat lain, generasi cucu {0} ke bawah', from: -Infinity, to: -2 },
];

type Drawn = Pick<GraphResult, 'people' | 'parents' | 'partners'>;

/** How many generations above the reference each connected person sits. */
function generationsFrom(graph: Drawn, reference: string) {
  const near = new Map<string, [string, number][]>();
  const add = (from: string, to: string, step: number) => {
    const list = near.get(from);
    if (list) list.push([to, step]);
    else near.set(from, [[to, step]]);
  };
  for (const link of graph.parents) {
    add(link.child, link.parent, 1);
    add(link.parent, link.child, -1);
  }
  for (const link of graph.partners) {
    add(link.a, link.b, 0);
    add(link.b, link.a, 0);
  }
  for (const list of near.values()) list.sort(([a], [b]) => a.localeCompare(b));
  const generation = new Map([[reference, 0]]);
  const queue = [reference];
  for (let i = 0; i < queue.length; i++)
    for (const [id, step] of near.get(queue[i]) || [])
      if (!generation.has(id)) {
        generation.set(id, generation.get(queue[i])! + step);
        queue.push(id);
      }
  return generation;
}

/**
 * Everyone once, under one level of headings. Nothing is nested or folded away: people
 * lose their place in deep hierarchies, older people most of all, while a few dozen
 * headings above short lists stay quick to search even with 500 names.
 */
export function familySections(
  graph: Drawn,
  reference: string,
  order: FamilyListOrder,
): FamilyListSection[] {
  const byAge = birthSequence(graph);
  if (order === 'name') {
    const letters = new Map<string, GraphPerson[]>();
    for (const person of [...graph.people].sort(
      (a, b) => a.name.localeCompare(b.name, 'id-ID') || byAge(a.id, b.id),
    )) {
      const first = person.name.normalize('NFKD').trim().charAt(0).toLocaleUpperCase('id-ID');
      const letter = /\p{L}/u.test(first) ? first : '#';
      letters.set(letter, [...(letters.get(letter) || []), person]);
    }
    return [...letters].map(([letter, people]) => ({
      id: `huruf-${letter}`,
      title: letter,
      people,
    }));
  }
  const referenceName = (() => {
    const person = graph.people.find((item) => item.id === reference);
    return person ? person.nickname || person.name.split(' ')[0] : '';
  })();
  const generation = generationsFrom(graph, reference);
  const sections = new Map<string, GraphPerson[]>();
  for (const person of graph.people) {
    const level = generation.get(person.id);
    const id =
      (person.id === reference ? 'inti' : relativeGroup(person.generation)) ??
      (level === undefined
        ? 'belum-terhubung'
        : distant.find((group) => level >= group.from && level <= group.to)!.id);
    sections.set(id, [...(sections.get(id) || []), person]);
  }
  const partners = new Map<string, string[]>();
  for (const { a, b } of graph.partners) {
    partners.set(a, [...(partners.get(a) || []), b]);
    partners.set(b, [...(partners.get(b) || []), a]);
  }
  const arrange = (id: string, people: GraphPerson[]) => {
    const rank = (person: GraphPerson) =>
      id === 'inti'
        ? person.id === reference
          ? 0
          : closestRank(person.generation)
        : id === 'leluhur' || id === 'lain-leluhur'
          ? generation.get(person.id) || 0
          : 0;
    const sorted = [...people].sort((a, b) => rank(a) - rank(b) || byAge(a.id, b.id));
    if (id === 'inti') return sorted;
    // Couples stay on neighbouring rows.
    const left = new Map(sorted.map((person) => [person.id, person]));
    const result: GraphPerson[] = [];
    for (const person of sorted)
      for (const next of [person.id, ...(partners.get(person.id) || [])]) {
        const found = left.get(next);
        if (found && left.delete(next)) result.push(found);
      }
    return result;
  };
  const titles = new Map([
    ...groups.map((group) => [group.id, group.title] as const),
    ...distant.map((group) => [group.id, group.title.replace('{0}', referenceName)] as const),
    ['belum-terhubung', 'Belum terhubung'] as const,
  ]);
  return [...sectionOrder, ...distant.map((group) => group.id), 'belum-terhubung']
    .filter((id) => sections.has(id))
    .map((id) => ({ id, title: titles.get(id)!, people: arrange(id, sections.get(id)!) }));
}

/** Whose child someone is, or else whose partner: many relatives share a name. */
export function familyTies(graph: Drawn) {
  const names = new Map(graph.people.map((person) => [person.id, person.name]));
  const ties = new Map<string, { kind: 'child' | 'partner'; names: string[] }>();
  for (const link of graph.partners)
    for (const [id, other] of [
      [link.a, link.b],
      [link.b, link.a],
    ])
      if (names.has(id) && names.has(other) && !link.former && !ties.has(id))
        ties.set(id, { kind: 'partner', names: [names.get(other)!] });
  const parents = new Map<string, Set<string>>();
  for (const link of graph.parents)
    if (link.type !== 'guardian' && names.has(link.parent) && names.has(link.child))
      parents.set(link.child, (parents.get(link.child) || new Set()).add(link.parent));
  const gender = new Map(graph.people.map((person) => [person.id, person.gender]));
  for (const [id, set] of parents)
    ties.set(id, {
      kind: 'child',
      names: [...set]
        .sort(
          (a, b) =>
            Number(gender.get(b) === 'male') - Number(gender.get(a) === 'male') ||
            a.localeCompare(b),
        )
        .map((parent) => names.get(parent)!),
    });
  return ties;
}
