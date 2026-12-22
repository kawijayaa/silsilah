import { expect, test } from 'vitest';
import { canSeeContacts, withoutContacts } from '../src/lib/privacy';
import { seedFamily } from '../src/lib/seed';
import type { Session } from '../src/lib/types';

const as = (id: string, role = 'family') => ({ role, memberIds: [id] }) as unknown as Session;
const family = seedFamily(0);
const person = (id: string) => family.people.find((p) => p.id === id)!;
const years = (n: number) => String(new Date().getFullYear() - n);

test('adults decide who sees their contact details', () => {
  const adult = { ...person('budi'), dob: '1961', deceased: false, phone: '0812' };
  expect(canSeeContacts(as('siti'), adult, family)).toBe(true);
  const hidden = { ...adult, contactsPrivate: true };
  expect(canSeeContacts(as('siti'), hidden, family)).toBe(false);
  expect(canSeeContacts(as('budi'), hidden, family)).toBe(true);
  expect(canSeeContacts(as('siti', 'admin'), hidden, family)).toBe(true);
  expect(withoutContacts(hidden)).not.toHaveProperty('phone');
  expect(withoutContacts(hidden).education).toEqual(hidden.education);
});
test("a child's school is withheld too, also when the year is a guess", () => {
  const school = [{ institution: 'SD Uji', qualification: '', years: '' }];
  const child = { ...person('naufal'), dob: years(12), deceased: false, education: school };
  expect(canSeeContacts(as('budi'), child, family)).toBe(false);
  expect(canSeeContacts(as('siti'), child, family)).toBe(true);
  expect(withoutContacts(child).education).toEqual([]);
  const guessed = { ...child, dob: years(20) };
  expect(canSeeContacts(as('budi'), guessed, family)).toBe(true);
  expect(canSeeContacts(as('budi'), { ...guessed, dobApprox: true }, family)).toBe(false);
});
