import { describe, expect, test } from 'vitest';
import { hasDepth, toTreeMode } from '../src/components/family/types';
import { demoFamily } from '../src/lib/demo-family';
import { visiblePeople } from '../src/lib/kinship';
import { seedFamily } from '../src/lib/seed';
import { treeSelection } from '../src/lib/tree-view';
import type { Family, LinkType } from '../src/lib/types';

const template = seedFamily(0).people[0];
/**
 * gf+gm have dad and aunt; dad+mum have me and sis; mgf is mum's father.
 * I have kid with ex and baby with wife, whose father is wdad; ward is in my care.
 */
function family(archived: string[] = []): Family {
  const ids =
    'gf gm dad aunt cousin mum mgf me sis nephew ex kid grandkid wife wdad baby ward loner'.split(
      ' ',
    );
  const link = (parent: string, child: string, type: LinkType = 'biological') => ({
    id: `${parent}-${child}`,
    parent,
    child,
    type,
  });
  return {
    ...seedFamily(0),
    people: ids.map((id) => ({
      ...template,
      id,
      name: id,
      gender: ['gf', 'dad', 'mgf', 'wdad'].includes(id) ? 'male' : 'female',
      archived: archived.includes(id),
    })),
    parents: [
      link('gf', 'dad'),
      link('gm', 'dad'),
      link('gf', 'aunt'),
      link('aunt', 'cousin'),
      link('mgf', 'mum'),
      link('dad', 'me'),
      link('mum', 'me'),
      link('dad', 'sis'),
      link('mum', 'sis'),
      link('sis', 'nephew'),
      link('me', 'kid'),
      link('ex', 'kid'),
      link('kid', 'grandkid'),
      link('me', 'baby', 'adoptive'),
      link('wife', 'baby', 'adoptive'),
      link('wdad', 'wife'),
      link('me', 'ward', 'guardian'),
    ],
    partners: [
      { id: 'gf-gm', a: 'gf', b: 'gm', former: false },
      { id: 'dad-mum', a: 'dad', b: 'mum', former: false },
      { id: 'me-ex', a: 'me', b: 'ex', former: true },
      { id: 'me-wife', a: 'wife', b: 'me', former: false },
    ],
    branches: [
      { id: 'maternal', name: 'M', founderIds: ['mgf'], includeSpouses: true, version: 1 },
    ],
  };
}
const select = (
  f: Family,
  view: Partial<Parameters<typeof treeSelection>[1]> & { focus: string; mode: string },
) => {
  const result = treeSelection(f, { depth: 0, ...view });
  return { ...result, shown: [...result.ids].sort() };
};
const names = (list: string) => list.split(' ').sort();
const close = 'me dad mum sis ex wife kid baby ward';

describe('close family', () => {
  test('shows parents, partners, siblings and children, but nobody’s in-laws', () => {
    const { shown, hidden } = select(family(), { focus: 'me', mode: 'family' });
    expect(shown).toEqual(names(close));
    expect(hidden!.get('wife')).toEqual({ parents: 1, partners: 0, children: 0 });
    expect(hidden!.get('dad')).toEqual({ parents: 2, partners: 0, children: 0 });
    expect(hidden!.get('sis')).toEqual({ parents: 0, partners: 0, children: 1 });
    expect(hidden!.has('me')).toBe(false);
  });
  test('grows and shrinks from a card, also through a card it just added', () => {
    const view = { focus: 'me', mode: 'family' };
    expect(select(family(), { ...view, expand: ['up:wife'] }).shown).toEqual(
      names(`${close} wdad`),
    );
    expect(select(family(), { ...view, expand: ['down:aunt', 'down:gf', 'up:dad'] }).shown).toEqual(
      names(`${close} gf gm aunt cousin`),
    );
    // A card that is not shown, or a malformed key, changes nothing.
    expect(
      select(family(), { ...view, expand: ['up:aunt', 'sideways:me', 'down:'] }).shown,
    ).toEqual(names(close));
  });
  test('never shows or counts archived people', () => {
    const { shown, hidden } = select(family(['wdad', 'mum']), { focus: 'me', mode: 'family' });
    expect(shown).toEqual(names(close.replace('mum ', '')));
    expect(hidden!.has('wife')).toBe(false);
  });
  test('copes with someone unconnected or unknown', () => {
    expect(select(family(), { focus: 'loner', mode: 'family' }).shown).toEqual(['loner']);
    expect(select(family(), { focus: 'nobody', mode: 'family' }).shown).toEqual([]);
  });
});

describe('one branch', () => {
  test('starts from the most distant ancestor on the father’s side and leaves in-laws closed', () => {
    const { shown, hidden } = select(family(), { focus: 'me', mode: 'branch' });
    expect(shown).toEqual(
      names('gf gm dad mum aunt cousin me sis nephew ex wife kid baby grandkid'),
    );
    expect(hidden!.get('mum')).toEqual({ parents: 1, partners: 0, children: 0 });
    expect(hidden!.get('wife')!.parents).toBe(1);
  });
  test('uses the chosen branch, and stops at the chosen generation', () => {
    const view = { focus: 'mum', mode: 'branch', branch: 'maternal' };
    expect(select(family(), { ...view, depth: 1 }).shown).toEqual(names('mgf mum dad'));
    expect(select(family(), { ...view, depth: 2 }).shown).toEqual(
      names('mgf mum dad me sis ex wife'),
    );
  });
  test('shows the line down to a focused person below the chosen generation', () => {
    const { shown } = select(family(), {
      focus: 'grandkid',
      mode: 'branch',
      branch: 'maternal',
      depth: 1,
    });
    expect(shown).toEqual(names('mgf mum dad me kid ex grandkid'));
  });
  test('an archived ancestor still leads to their descendants', () => {
    const { shown } = select(family(['mgf']), { focus: 'me', mode: 'branch', branch: 'maternal' });
    expect(shown).not.toContain('mgf');
    expect(shown).toContain('mum');
  });
});

test('hidden counts always match what opening the card adds', () => {
  const f = demoFamily();
  const people = f.people.filter((person) => !person.archived);
  for (const { id: focus } of people.filter((_, index) => index % 40 === 0)) {
    const { ids, hidden } = treeSelection(f, { focus, mode: 'family', depth: 0 });
    for (const [id, counts] of hidden!) {
      expect(ids.has(id)).toBe(true);
      const up = treeSelection(f, { focus, mode: 'family', depth: 0, expand: [`up:${id}`] });
      expect(up.ids.size - ids.size).toBe(counts.parents);
      const both = treeSelection(f, {
        focus,
        mode: 'family',
        depth: 0,
        expand: [`up:${id}`, `down:${id}`],
      });
      expect(both.hidden!.has(id)).toBe(false);
    }
  }
});

test('the older views and the whole family are unchanged', () => {
  const f = demoFamily();
  for (const mode of ['all', 'nearby', 'ancestors', 'descendants'])
    expect(treeSelection(f, { focus: 'adi', mode, depth: 2 })).toEqual(
      visiblePeople(f, 'adi', mode, 2, []),
    );
});

test('links open the view they name; older links keep their meaning', () => {
  expect(toTreeMode()).toBe('family');
  expect(toTreeMode('all')).toBe('all');
  expect(toTreeMode('ancestors')).toBe('ancestors');
  expect(toTreeMode('nonsense')).toBe('family');
  expect(toTreeMode(null, { depth: true })).toBe('nearby');
  expect(toTreeMode(null, { branch: true })).toBe('branch');
  expect(hasDepth('family')).toBe(false);
  expect(hasDepth('branch')).toBe(true);
});
