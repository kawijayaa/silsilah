import type { Kinship } from './kinship';
import { namedRelationshipLabel } from './i18n';
import type { Gender, Relation, RelationAnswer, RelationHop, RelationRole } from './types';

const NOT_FOUND = 'Belum ditemukan hubungan';
const singleSteps: Record<string, string> = {
  pasangan: 'Pasangan',
  'mantan pasangan': 'Mantan pasangan',
  wali: 'Wali',
  'anak asuh': 'Anak asuh',
};
/** Words that are correct but that few people could place without thinking. */
const vague = /^(Sesama ipar|Besan|Saudara leluhur|Keturunan saudara|Sepupu (?!pertama|ipar))/;

const role = (relation: Relation, gender: Gender): RelationRole => ({
  label: relation.label,
  gender,
  ...(relation.seniority ? { seniority: relation.seniority } : {}),
  ...(relation.via ? { via: relation.via } : {}),
});

/**
 * Says how two people are related in as few familiar words as possible. Most of a large
 * family has no single word ("ancestor of my brother's wife"), so the route is cut into
 * the fewest stretches that do have one, each starting where the last ended.
 */
export function relationAnswer(kinship: Kinship, a: string, b: string): RelationAnswer {
  const relation = kinship.relate(a, b);
  const genderOf = (id: string) => kinship.people.get(id)!.gender;
  const nameOf = (id: string) => kinship.people.get(id)!.name;
  const named = !!namedRelationshipLabel(relation.label);
  const back = kinship.relate(b, a);
  const answer: RelationAnswer = {
    ...relation,
    hops: [],
    meet: [],
    roles: [],
    ...(named && a !== b && relation.path.length && namedRelationshipLabel(back.label)
      ? { reverse: role(back, genderOf(a)) }
      : {}),
  };
  if (a === b || !relation.path.length) return answer;
  const hop = (from: string, to: string, value: Relation): RelationHop => ({
    ...role(value, genderOf(to)),
    from,
    to,
    name: nameOf(to),
  });

  if (named) answer.hops = [hop(a, b, relation)];
  else {
    const { path, steps } = relation;
    // best[i] is the cheapest way to describe path[i] starting from `a`.
    const best: { cost: number; previous: number; value: Relation }[] = [
      { cost: 0, previous: -1, value: relation },
    ];
    for (let end = 1; end < path.length; end++)
      for (let start = 0; start < end; start++) {
        let value = kinship.relate(path[start], path[end]);
        const length = end - start;
        // A longer relationship by blood is true as well, but is not the route drawn here.
        if (!namedRelationshipLabel(value.label) || value.steps.length > length) {
          if (length > 1) continue;
          const step = steps[start];
          value = {
            ...value,
            label: singleSteps[step] || value.label,
            path: [path[start], path[end]],
            steps: [step],
            seniority: undefined,
            via: undefined,
          };
        }
        const cost =
          best[start].cost +
          1 +
          (vague.test(value.label) ? 0.6 : 0) -
          // "My great-grandson's wife" is easier than "my grandson's daughter-in-law".
          (value.label === 'Pasangan' ? 0.1 : 0) +
          length ** 2 * 0.001;
        if (!best[end] || cost < best[end].cost) best[end] = { cost, previous: start, value };
      }
    const stretches: { start: number; end: number; value: Relation }[] = [];
    for (let end = path.length - 1; end > 0; end = best[end].previous)
      stretches.unshift({ start: best[end].previous, end, value: best[end].value });
    answer.hops = stretches.map(({ start, end, value }) => hop(path[start], path[end], value));
    // Two routes can be equally short; draw the one the words describe.
    answer.path = [a, ...stretches.flatMap(({ value }) => value.path.slice(1))];
    answer.steps = stretches.flatMap(({ value }) => value.steps);
  }

  answer.roles = answer.path.map((id) => {
    const own = kinship.relate(a, id);
    return id !== a && namedRelationshipLabel(own.label) && own.label !== NOT_FOUND
      ? role(own, genderOf(id))
      : null;
  });
  // Where two lines of descent meet: the ancestor on the route, and their partner when
  // both lines descend from the couple.
  const turn = answer.steps.findIndex(
    (step, i) => step === 'anak' && answer.steps[i - 1] === 'orang tua',
  );
  if (named && turn > 0 && answer.steps.every((step) => step === 'orang tua' || step === 'anak')) {
    const parents = (id: string) => (kinship.parents.get(id) || []).map((link) => link.parent);
    const top = answer.path[turn];
    const others = parents(answer.path[turn - 1]).filter(
      (id) => id !== top && parents(answer.path[turn + 1]).includes(id),
    );
    answer.meet = [...new Set([top, ...others])].map((id) => hop(a, id, kinship.relate(a, id)));
  }
  return answer;
}
