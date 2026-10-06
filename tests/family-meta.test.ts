import { expect, test } from 'vitest';
import { familyMeta } from '../src/lib/family-meta';
import { seedFamily } from '../src/lib/seed';
import { submitProfileRequest } from '../src/lib/profile-requests';
import type { Session } from '../src/lib/types';

test('initial metadata keeps family and admin visibility separate', () => {
  const family = seedFamily(0);
  const session: Session = {
    id: 'session',
    role: 'family',
    username: 'test',
    personId: 'siti',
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
