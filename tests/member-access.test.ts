import { expect, test } from 'vitest';
import { canChooseIdentity, canRequestProfileChange } from '../src/lib/member-access';
test('assigned family accounts can choose and request edits only for assigned identities', () => {
  const session = { role: 'family' as const, personId: 'siti', memberIds: ['siti', 'naufal'] };
  expect(canChooseIdentity(session, 'naufal')).toBe(true);
  expect(canChooseIdentity(session, 'adi')).toBe(false);
  expect(canRequestProfileChange(session, 'naufal')).toBe(true);
  expect(canRequestProfileChange(session, 'adi')).toBe(false);
  expect(canRequestProfileChange({ ...session, memberIds: [] }, 'siti')).toBe(false);
});
test('unassigned accounts retain their selected profile and admins can choose any identity', () => {
  const session = { role: 'family' as const, personId: 'siti', memberIds: null };
  expect(canChooseIdentity(session, 'adi')).toBe(true);
  expect(canRequestProfileChange(session, 'siti')).toBe(true);
  expect(canRequestProfileChange(session, 'adi')).toBe(false);
  expect(canChooseIdentity({ role: 'admin', memberIds: ['siti'] }, 'adi')).toBe(true);
});
