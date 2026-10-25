import { expect, it } from 'vitest';
import { seedFamily } from '../src/lib/seed';
import type { Session } from '../src/lib/types';
import { submitProfileRequest, reviewProfileRequest } from '../src/lib/profile-requests';
const familySession = {
  role: 'family',
  personId: 'siti',
  username: 'member',
  userId: 'account',
} as Session;
const admin = { ...familySession, role: 'admin', username: 'admin' } as Session;
it('keeps requests separate until approval, preserves identity and increments version', () => {
  const f = seedFamily(0),
    p = f.people.find((p) => p.id === 'siti')!;
  const occupation = p.occupation,
    version = p.version;
  const r = submitProfileRequest(f, familySession, p.id, { ...p, occupation: 'New occupation' });
  expect(p.occupation).toBe(occupation);
  expect(r.changes).toEqual({ occupation: 'New occupation' });
  reviewProfileRequest(f, admin, r.id, 'approve');
  expect(p.occupation).toBe('New occupation');
  expect(p.version).toBe(version + 1);
  expect(p.id).toBe('siti');
  expect(r.status).toBe('approved');
  expect(() => reviewProfileRequest(f, admin, r.id, 'approve')).toThrow();
});
it('denies other profiles, family approval, duplicates, stale edits and empty changes', () => {
  const f = seedFamily(0),
    p = f.people.find((p) => p.id === 'siti')!;
  expect(() => submitProfileRequest(f, { ...familySession, personId: 'budi' }, p.id, p)).toThrow();
  expect(() => submitProfileRequest(f, familySession, p.id, p)).toThrow();
  const r = submitProfileRequest(f, familySession, p.id, { ...p, residence: 'New city' });
  expect(() =>
    submitProfileRequest(f, familySession, p.id, { ...p, residence: 'Other city' }),
  ).toThrow();
  expect(() => reviewProfileRequest(f, familySession, r.id, 'approve')).toThrow();
  p.version++;
  expect(() => reviewProfileRequest(f, admin, r.id, 'approve')).toThrow();
  reviewProfileRequest(f, admin, r.id, 'reject', 'Update required');
  expect(p.residence).not.toBe('New city');
  expect(r.status).toBe('rejected');
});

it('assigned accounts can request changes for a second assigned member without claiming that identity', () => {
  const family = seedFamily(0);
  const person = family.people.find((person) => person.id === 'naufal')!;
  const session = { ...familySession, memberIds: ['siti', 'naufal'] };
  const request = submitProfileRequest(family, session, person.id, {
    ...person,
    residence: 'Assigned profile city',
  });
  expect(request.personId).toBe('naufal');
  expect(request.userId).toBe(session.userId);
  const other = family.people.find((person) => person.id === 'adi')!;
  expect(() =>
    submitProfileRequest(family, session, other.id, { ...other, residence: 'Forbidden' }),
  ).toThrow();
});
