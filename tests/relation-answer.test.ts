import { expect, test } from 'vitest';
import { demoFamily } from '../src/lib/demo-family';
import { Kinship } from '../src/lib/kinship';
import { relationAnswer } from '../src/lib/relation-answer';
import { relationDrawing, relationOverview } from '../src/lib/relation-drawing';
import { relationSentences, relationTitle, reverseSentence } from '../src/lib/relation-words';
import type { Family } from '../src/lib/types';

const family = demoFamily();
const kinship = new Kinship(family);
const person = (id: string) => kinship.people.get(id)!;
const say = (a: string, b: string, locale: 'id' | 'en' = 'id', self: string | undefined = a) =>
  relationSentences(relationAnswer(kinship, a, b).hops, person(a), self, locale).join(' ');
/** A small family from "child < parent parent" and "a = b" lines. */
function build(lines: string[]): Family {
  const ids = new Set(lines.flatMap((line) => line.split(/ [<=~] | /)));
  const template = person('siti');
  return {
    ...family,
    people: [...ids].map((id) => ({
      ...template,
      id,
      name: id,
      nickname: '',
      dob: '',
      birthOrder: null,
      gender: 'unknown' as const,
    })),
    parents: lines.flatMap((line) => {
      const [child, , ...parents] = line.split(' ');
      if (line.includes('=')) return [];
      return parents.map((parent) => ({
        id: `${child}-${parent}`,
        child,
        parent,
        type: line.includes('~') ? ('guardian' as const) : ('biological' as const),
      }));
    }),
    partners: lines
      .filter((line) => line.includes('='))
      .map((line) => {
        const [a, b] = line.split(' = ');
        return { id: line, a, b, former: false };
      }),
  };
}

test('a blood relative is answered in one sentence, with the shared ancestors', () => {
  const answer = relationAnswer(kinship, 'naufal', 'alya');
  expect(answer.hops).toHaveLength(1);
  expect(answer.meet.map((hop) => hop.to).sort()).toEqual(['rahmat', 'sri']);
  expect(say('naufal', 'alya')).toBe(`${person('alya').name} adalah sepupu pertama Anda.`);
  expect(say('naufal', 'alya', 'en')).toBe(`${person('alya').name} is your first cousin.`);
  expect(say('naufal', 'alya', 'en', 'someone')).toBe(
    `${person('alya').name} is ${person('naufal').name}’s first cousin.`,
  );
});
test('the opposite direction is said only when it differs', () => {
  const reverse = (a: string, b: string) =>
    reverseSentence(relationAnswer(kinship, a, b), person(a), person(b), a, 'id');
  expect(reverse('naufal', 'rizky')).toMatch(/^Sebaliknya, Anda adalah keponakan/);
  expect(reverse('naufal', 'alya')).toBeNull();
});
test('a relative without a name of their own is described through closer ones', () => {
  const tree = new Kinship(
    build(['me < dad', 'bro < dad', 'bro = dewi', 'dewi < p', 'p < q', 'q < r', 'r < darma']),
  );
  const answer = relationAnswer(tree, 'me', 'darma');
  expect(answer.label).toContain('→');
  const sentences = relationSentences(answer.hops, { id: 'me', name: 'me' }, 'me', 'id');
  expect(sentences).toEqual(['darma adalah leluhur dari dewi, ipar Anda.']);
  expect(relationSentences(answer.hops, { id: 'me', name: 'me' }, 'me', 'en')).toEqual([
    'darma is an ancestor of dewi, your sibling-in-law.',
  ]);
});
test('marriage is preferred over a shorter route through a guardian', () => {
  const tree = new Kinship(
    build([
      'me < dad',
      'bro < dad',
      'bro = dewi',
      'dewi < mum',
      'ward ~ me',
      'ward ~ mum',
      'far ~ mum',
    ]),
  );
  expect(tree.relate('me', 'mum').path).toEqual(['me', 'dad', 'bro', 'dewi', 'mum']);
  expect(tree.relate('me', 'ward').label).toBe('Anak asuh');
  expect(tree.relate('ward', 'me').label).toBe('Wali');
  // Somebody only reachable through guardianship is still found.
  expect(tree.relate('me', 'far').path.at(-2)).toBe('mum');
});
test('everyone in the demo family gets an answer that follows its own route', () => {
  for (const other of family.people) {
    if (other.archived || other.id === 'siti') continue;
    const answer = relationAnswer(kinship, 'siti', other.id);
    if (!answer.path.length) continue;
    expect(answer.path[0]).toBe('siti');
    expect(answer.path.at(-1)).toBe(other.id);
    expect(answer.steps).toHaveLength(answer.path.length - 1);
    expect(new Set(answer.path).size).toBe(answer.path.length);
    expect(answer.hops.length).toBeLessThanOrEqual(5);
    expect(answer.hops[0].from).toBe('siti');
    expect(answer.hops.at(-1)!.to).toBe(other.id);
    const sentence = say('siti', other.id);
    expect(sentence).not.toMatch(/→|undefined|\(|\d/);
  }
}, 20000);

const up = 'orang tua',
  down = 'anak',
  partner = 'pasangan';
test('the drawing puts a shared couple on top, centred over both lines', () => {
  const drawing = relationDrawing(['a', 'p', 'g', 'q', 'b'], [up, up, down, down], {
    couple: ['g', 'h'],
  });
  const at = (id: string) => {
    const node = drawing.nodes.find((item) => item.id === id)!;
    return [node.column, node.row];
  };
  expect(at('g')).toEqual([0, 0]);
  expect(at('h')).toEqual([1, 0]);
  expect(drawing.couple).toEqual({ column: 0.5, row: 0 });
  expect([at('a'), at('p'), at('q'), at('b')]).toEqual([
    [0, 2],
    [0, 1],
    [1, 1],
    [1, 2],
  ]);
  expect(drawing.columns).toBe(2);
});
test('long straight stretches fold, except people the answer names', () => {
  const path = 'abcdefg'.split('');
  const steps = Array(6).fill(up);
  const folded = relationDrawing(path, steps);
  expect(folded.nodes.map((node) => node.id)).toEqual(['a', 'g']);
  expect(folded.folds).toEqual([{ column: 0, row: 1, count: 5 }]);
  expect(folded.lines).toHaveLength(2);
  expect(relationDrawing(path, steps, { keep: ['d'] }).folds.map((f) => f.count)).toEqual([2, 2]);
  expect(relationDrawing(path, steps, { expanded: true }).nodes).toHaveLength(7);
  // A single generation is shown: a fold would take as much room as the person.
  expect(relationDrawing(['a', 'b', 'c'], [up, up]).nodes).toHaveLength(3);
});
test('no two people on any demo route are drawn in the same place', () => {
  for (const other of family.people) {
    if (other.archived || other.id === 'siti') continue;
    const { path, steps, hops, meet } = relationAnswer(kinship, 'siti', other.id);
    if (!path.length) continue;
    for (const expanded of [false, true]) {
      const drawing = relationDrawing(path, steps, {
        expanded,
        keep: hops.map((hop) => hop.to),
        couple: meet.length === 2 ? [meet[0].to, meet[1].to] : undefined,
      });
      const overview = relationOverview(
        path,
        steps,
        hops.map((hop) => hop.to),
      );
      const places = overview.nodes.map((node) => `${node.column}/${node.row}`);
      expect(new Set(places).size).toBe(places.length);
      const cells = [...drawing.nodes, ...drawing.folds];
      for (const x of cells)
        for (const y of cells)
          if (x !== y && x.row === y.row)
            expect(Math.abs(x.column - y.column), `${other.id}`).toBeGreaterThanOrEqual(1);
    }
  }
}, 20000);
test('marriages sit side by side and weak links are marked', () => {
  const drawing = relationDrawing(['a', 'b', 'c'], [partner, 'wali']);
  expect(drawing.nodes.map(({ column, row }) => [column, row])).toEqual([
    [0, 1],
    [1, 1],
    [1, 0],
  ]);
  expect(drawing.lines.map(({ kind, weak }) => [kind, weak])).toEqual([
    ['partner', false],
    ['parent', true],
  ]);
});
test('the overview of a long route keeps only the people the answer names', () => {
  // My brother's wife's great-grandmother's brother.
  const path = 'abcdefghi'.split('');
  const steps = [up, down, partner, up, up, up, up, down];
  const overview = relationOverview(path, steps, ['d', 'g', 'i']);
  expect(overview.nodes.map(({ id, column, row }) => [id, column, row])).toEqual([
    ['a', 0, 1],
    ['d', 1, 1],
    ['g', 1, 0],
    ['i', 2, 0],
  ]);
  expect(overview.lines.every((line) => line.weak)).toBe(true);
});
test('a profile says whose relative it is, with the finer detail beside it', () => {
  const uncle = { label: 'Paman', gender: 'male', seniority: 'younger', via: 'male' } as const;
  expect(relationTitle(uncle, 'Siti', 'id')).toEqual({ title: 'Paman Siti', detail: 'adik ayah' });
  expect(relationTitle(uncle, null, 'id').title).toBe('Paman Anda');
  expect(relationTitle(uncle, 'Siti', 'en').title).toBe('Siti’s uncle');
  expect(relationTitle(uncle, null, 'en').title).toBe('Your uncle');
  const elder = { label: 'Leluhur 5 generasi', gender: 'male' } as const;
  expect(relationTitle(elder, null, 'id')).toEqual({ title: 'Leluhur Anda', detail: '5 generasi' });
  expect(relationTitle({ label: 'Pasangan', gender: 'male' }, 'Siti', 'id')).toEqual({
    title: 'Suami Siti',
    detail: '',
  });
});
