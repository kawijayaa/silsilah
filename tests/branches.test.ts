import { expect, test } from 'vitest';
import { seedFamily } from '../src/lib/seed';
import {
  branchSchema,
  saveBranch,
  deleteBranch,
  updateBranchMembership,
} from '../src/lib/branches';
import { prepareImport } from '../src/lib/import-family';
test('ancestry membership is automatic, supports multiple branches and does not spread into spouse lineages', () => {
  const family = seedFamily(0);
  const first = saveBranch(family, {
    name: 'Wiratama',
    founderIds: ['hasan'],
    includeSpouses: false,
  });
  const ids = () =>
    family.people
      .filter((person) => person.branchIds?.includes(first.id))
      .map((person) => person.id);
  expect(ids()).toContain('siti');
  expect(ids()).toContain('naufal');
  expect(ids()).not.toContain('adi');
  saveBranch(family, { ...first, includeSpouses: true });
  expect(ids()).toContain('adi');
  const second = saveBranch(family, {
    name: 'Pratama',
    founderIds: ['adi'],
    includeSpouses: false,
  });
  expect(family.people.find((person) => person.id === 'naufal')!.branchIds).toEqual([
    first.id,
    second.id,
  ]);
  // A spouse's other ancestors/children do not become descendants of the founders.
  family.people.push({ ...family.people[0], id: 'outside', branchIds: [] });
  family.parents.push({ id: 'outside-link', parent: 'adi', child: 'outside', type: 'biological' });
  updateBranchMembership(family);
  expect(family.people.find((person) => person.id === 'outside')!.branchIds).toEqual([second.id]);
});
test('adding and removing ancestry links updates membership, excluding guardians and former spouses', () => {
  const family = seedFamily(0);
  const branch = saveBranch(family, { name: 'Aditya', founderIds: ['siti'], includeSpouses: true });
  family.people.push({ ...family.people[0], id: 'new-child', branchIds: [] });
  family.parents.push({ id: 'new-link', parent: 'siti', child: 'new-child', type: 'guardian' });
  updateBranchMembership(family);
  expect(family.people.at(-1)!.branchIds).toEqual([]);
  family.parents.at(-1)!.type = 'adoptive';
  updateBranchMembership(family);
  expect(family.people.at(-1)!.branchIds).toEqual([branch.id]);
  family.parents.pop();
  family.partners.find((pair) => pair.a === 'siti' && pair.b === 'adi')!.former = true;
  updateBranchMembership(family);
  expect(family.people.at(-1)!.branchIds).toEqual([]);
  expect(family.people.find((person) => person.id === 'adi')!.branchIds).toEqual([]);
});
test('branch validation and versions prevent stale edits and duplicate names', () => {
  const family = seedFamily(0);
  expect(branchSchema.safeParse({ id: 'x', name: 'X', founderIds: [] }).success).toBe(false);
  const branch = saveBranch(family, {
    name: 'Wiratama',
    founderIds: ['hasan'],
    includeSpouses: false,
  });
  expect(() =>
    saveBranch(family, { name: 'wiratama', founderIds: ['siti'], includeSpouses: false }),
  ).toThrow();
  expect(() => saveBranch(family, { ...branch, version: 0 })).toThrow();
  expect(() => deleteBranch(family, branch.id, 0)).toThrow();
  deleteBranch(family, branch.id, branch.version);
  expect(family.people.every((person) => !person.branchIds!.length)).toBe(true);
});
test('JSON backups preserve branches and reject unknown founders', () => {
  const family = seedFamily(0);
  saveBranch(family, { name: 'Wiratama', founderIds: ['hasan'], includeSpouses: false });
  const imported = prepareImport(family, family, 'replace');
  expect(imported.branches).toEqual(family.branches);
  expect(() =>
    prepareImport(
      { ...family, branches: [{ ...family.branches![0], founderIds: ['missing'] }] },
      family,
      'replace',
    ),
  ).toThrow();
  // Membership is derived, so people exported with a branch import without it.
  const people = family.people.map((person) => ({ ...person, branchIds: ['gone'] }));
  expect(prepareImport({ people }, family, 'replace').people[0].branchIds).toEqual([]);
});
