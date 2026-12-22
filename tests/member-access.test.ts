import { expect, test } from 'vitest';
import {
  canChooseIdentity,
  canRequestProfileChange,
  isLinkedAccount,
} from '../src/lib/member-access';
test('assigned family accounts can choose and request edits only for assigned identities', () => {
  const session = { role: 'family' as const, personId: 'siti', memberIds: ['siti', 'naufal'] };
  expect(canChooseIdentity(session, 'naufal')).toBe(true);
  expect(canChooseIdentity(session, 'adi')).toBe(false);
  expect(canRequestProfileChange(session, 'naufal')).toBe(true);
  expect(canRequestProfileChange(session, 'adi')).toBe(false);
});
test('family accounts without assigned members can only look', () => {
  for (const memberIds of [null, []]) {
    const session = { role: 'family' as const, personId: 'siti', memberIds };
    expect(canRequestProfileChange(session, 'siti')).toBe(false);
    expect(canRequestProfileChange(session, 'adi')).toBe(false);
    expect(isLinkedAccount(session)).toBe(false);
  }
  expect(canRequestProfileChange({ role: 'admin', memberIds: null }, 'adi')).toBe(false);
});
test('unassigned accounts and admins can choose any identity', () => {
  expect(canChooseIdentity({ role: 'family', memberIds: null }, 'adi')).toBe(true);
  expect(canChooseIdentity({ role: 'admin', memberIds: ['siti'] }, 'adi')).toBe(true);
});
