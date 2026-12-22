import { expect, test } from 'vitest';
import { familyMeta } from '../src/lib/family-meta';
import { seedFamily } from '../src/lib/seed';
import { demoFamily } from '../src/lib/demo-family';
import { submitProfileRequest } from '../src/lib/profile-requests';
import type { Session } from '../src/lib/types';

test('initial metadata keeps family and admin visibility separate', () => {
  const family = seedFamily(0);
  const session: Session = {
    id: 'session',
    role: 'family',
    username: 'test',
    personId: 'siti',
    memberIds: ['siti'],
    exp: 1,
    epoch: 1,
    credentialVersion: 'test',
  };
  const person = family.people.find((p) => p.id === 'siti')!;
  submitProfileRequest(family, session, person.id, { ...person, occupation: 'Updated occupation' });
  const viewer = familyMeta(family, session);
  expect(viewer.startingPerson?.id).toBe('siti');
  expect(viewer.pendingRequests).toBe(0);
  expect(viewer.audit).toEqual([]);
  expect(JSON.stringify(viewer)).not.toContain('Updated occupation');
  const admin = familyMeta(family, { ...session, role: 'admin' }, 'budi', 'rahmat');
  expect(admin.pendingRequests).toBe(1);
  expect(admin.referencePerson?.id).toBe('budi');
  expect(admin.focusPerson?.id).toBe('rahmat');
  expect(admin.count).toBe(family.people.filter((p) => !p.archived).length);
});

const session: Session = {
  id: 'test',
  role: 'admin',
  username: 'admin',
  exp: 0,
  epoch: 0,
  credentialVersion: 'local-test',
  personId: 'siti',
};
test('indexed metadata preserves active branch counts, archived founders and private role-specific data', () => {
  const family = demoFamily();
  family.people.find((p) => p.id === 'siti')!.archived = true;
  const founder = family.branches![0].founderIds[0];
  family.people.find((p) => p.id === founder)!.archived = true;
  const meta = familyMeta(family, session, 'siti', 'adi');
  expect(meta.referencePerson).toBeNull();
  expect(meta.focusPerson?.id).toBe('adi');
  expect(family.people.find((p) => p.id === meta.startingPerson?.id)?.archived).not.toBe(true);
  for (const branch of meta.branches) {
    const members = family.people.filter((p) => !p.archived && p.branchIds?.includes(branch.id));
    expect(branch.count).toBe(members.length);
    expect(branch.startingPerson?.id || null).toBe(members[0]?.id || null);
    expect(branch.founders.map((p) => p.id)).toEqual(
      branch.founderIds.filter((id) => family.people.some((p) => p.id === id)),
    );
  }
  const viewer = familyMeta(family, { ...session, role: 'family' });
  expect(viewer.audit).toEqual([]);
  expect(viewer.pendingRequests).toBe(0);
  expect(viewer.count + viewer.archived).toBe(family.people.length);
});

test('archived branch founders are visible to administrators only', () => {
  const family = seedFamily(0);
  const founder = family.people.find((p) => p.id === 'siti')!;
  family.branches = [
    { id: 'branch', name: 'Cabang', founderIds: [founder.id], includeSpouses: false, version: 1 },
  ];
  founder.archived = true;
  const viewer = familyMeta(family, { ...session, role: 'family' });
  expect(viewer.branches[0].founders).toEqual([]);
  expect(JSON.stringify(viewer)).not.toContain(founder.name);
  const admin = familyMeta(family, session);
  expect(admin.branches[0].founders.map((p) => p.id)).toEqual([founder.id]);
});

test('an empty family has no starting person, and no member id is special', () => {
  const family = seedFamily(0);
  const viewer = { ...session, personId: undefined };
  expect(familyMeta(family, viewer).startingPerson?.id).toBe('siti');
  delete family.startingPersonId;
  expect(familyMeta(family, viewer).startingPerson?.id).toBe(family.people[0].id);
  family.people = [];
  family.parents = [];
  family.partners = [];
  expect(familyMeta(family, viewer, '', '')).toMatchObject({
    startingPerson: null,
    referencePerson: null,
    focusPerson: null,
    count: 0,
  });
});
