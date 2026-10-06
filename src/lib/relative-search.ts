import { memberAge } from './dates';
import { Kinship } from './kinship';
import { summary, type Family, type Relation, type Summary } from './types';

export const relativeKinds = {
  cousins: 'Sepupu',
  siblings: 'Saudara',
  parents: 'Orang tua',
  children: 'Anak',
  grandparents: 'Kakek / nenek',
  grandchildren: 'Cucu',
  uncles: 'Paman / bibi',
  nephews: 'Keponakan',
  partners: 'Pasangan',
  inlaws: 'Ipar',
  age: 'Usia sebaya',
} as const;
export type RelativeKind = keyof typeof relativeKinds;
export type RelativeMatch = {
  person: Summary;
  relation: string;
  age: ReturnType<typeof memberAge>;
};
export type RelativeResults = { people: RelativeMatch[]; total: number; offset: number };

function matches(relation: Relation, kind: RelativeKind) {
  const steps = relation.steps;
  const up = steps.filter((step) => step === 'orang tua').length;
  const down = steps.filter((step) => step === 'anak').length;
  if (kind === 'partners') return steps.length === 1 && steps[0] === 'pasangan';
  if (kind === 'inlaws') return /^Ipar(?: |$)/.test(relation.label);
  if (up + down !== steps.length) return false;
  switch (kind) {
    case 'cousins':
      return up >= 2 && up === down;
    case 'siblings':
      return up === 1 && down === 1;
    case 'parents':
      return up === 1 && down === 0;
    case 'children':
      return up === 0 && down === 1;
    case 'grandparents':
      return up === 2 && down === 0;
    case 'grandchildren':
      return up === 0 && down === 2;
    case 'uncles':
      return up === 2 && down === 1;
    case 'nephews':
      return up === 1 && down === 2;
    default:
      return false;
  }
}

/** Search the full private family, independently of the current graph filter. */
export function findRelatives(
  family: Family,
  reference: string,
  kind: RelativeKind,
  years = 5,
  offset = 0,
  today = new Date(),
): RelativeResults {
  const kinship = new Kinship(family),
    ref = kinship.people.get(reference);
  if (!ref) throw new Error('Anggota tidak ditemukan.');
  const refAge = memberAge(ref.dob, ref.deceased, ref.dod, today);
  if (kind === 'age' && (!refAge || ref.deceased))
    throw new Error('Pilih anggota hidup dengan tanggal lahir untuk mencari usia sebaya.');
  const distance = (age: NonNullable<ReturnType<typeof memberAge>>) =>
    Math.max(0, refAge!.min - age.max, age.min - refAge!.max);
  const spouses = new Set(
    family.partners
      .filter((pair) => !pair.former && (pair.a === reference || pair.b === reference))
      .map((pair) => (pair.a === reference ? pair.b : pair.a)),
  );
  const people: RelativeMatch[] = [];
  for (const person of kinship.people.values()) {
    if (person.id === reference) continue;
    const age = memberAge(person.dob, person.deceased, person.dod, today);
    if (kind === 'age' && (person.deceased || !age || distance(age) > years)) continue;
    const relation = kinship.relate(reference, person.id);
    if (kind === 'partners' ? !spouses.has(person.id) : kind !== 'age' && !matches(relation, kind))
      continue;
    people.push({
      person: summary(person),
      relation:
        kind === 'partners'
          ? 'Pasangan'
          : relation.label.includes(' → ')
            ? 'Kerabat'
            : relation.label,
      age,
    });
  }
  people.sort(
    (a, b) =>
      (kind === 'age' ? distance(a.age!) - distance(b.age!) : 0) ||
      a.person.name.localeCompare(b.person.name) ||
      a.person.id.localeCompare(b.person.id),
  );
  return { people: people.slice(offset, offset + 20), total: people.length, offset };
}
