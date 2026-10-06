import { expect, test } from 'vitest';
import { memberAge } from '../src/lib/dates';
import { seedFamily } from '../src/lib/seed';
import { summary } from '../src/lib/types';
test('age follows the birthday and stops at death, rather than continuing to increase', () => {
  const today = new Date(2026, 9, 6);
  expect(memberAge('1980-10-07', false, '', today)).toEqual({ min: 45, max: 45 });
  expect(memberAge('1980-10-06', false, '', today)).toEqual({ min: 46, max: 46 });
  expect(memberAge('1980-10-07', true, '2020-10-06', today)).toEqual({ min: 39, max: 39 });
  expect(memberAge('2026-10-06', false, '', today)).toEqual({ min: 0, max: 0 });
  expect(memberAge('2000-02-29', false, '', new Date(2025, 1, 28))).toEqual({ min: 24, max: 24 });
  expect(memberAge('2000-02-29', false, '', new Date(2025, 2, 1))).toEqual({ min: 25, max: 25 });
});
test('partial dates give honest age ranges and missing or invalid dates do not invent ages', () => {
  const today = new Date(2026, 9, 6);
  expect(memberAge('1980', false, '', today)).toEqual({ min: 45, max: 46 });
  expect(memberAge('1980-10', false, '', today)).toEqual({ min: 45, max: 46 });
  expect(memberAge('1980', true, '2020', today)).toEqual({ min: 39, max: 40 });
  expect(memberAge('1980-01-01', true, '', today)).toBeNull();
  for (const dob of ['', 'bad', '1980-02-30', '0000', '2027-01-01'])
    expect(memberAge(dob, false, '', today)).toBeNull();
  expect(memberAge('1980', true, '1979', today)).toBeNull();
});
test('member summaries retain date of death for the graph without embedded photos', () => {
  const person = seedFamily(0).people[0];
  person.deceased = true;
  person.dod = '2020';
  expect(summary(person).dod).toBe('2020');
  expect(summary(person)).not.toHaveProperty('photo');
});
