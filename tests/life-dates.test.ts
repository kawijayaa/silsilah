import { expect, test } from 'vitest';
import { personSchema, validateLifeDates } from '../src/lib/validation';
import { normalizePerson } from '../src/lib/profile-fields';
import type { Person } from '../src/lib/types';
import { translate } from '../src/lib/i18n';
test('death dates allow unknown and partial historical dates', () => {
  expect(() => validateLifeDates({ dob: '1900', deceased: true })).not.toThrow();
  expect(() => validateLifeDates({ dob: '1900-10', dod: '1900', deceased: true })).not.toThrow();
  expect(() => validateLifeDates({ dob: '1900', dod: '1980-01-02', deceased: true })).not.toThrow();
});
test('death dates reject invalid, future, reversed, and living-member dates', () => {
  for (const dod of ['1980-02-30', '2999', '1899'])
    expect(() => validateLifeDates({ dob: '1900', dod, deceased: true })).toThrow();
  expect(() => validateLifeDates({ dob: '1900', dod: '1980', deceased: false })).toThrow();
});
test('living profiles clear stale death dates and labels are translated', () => {
  expect(
    normalizePerson({
      deceased: false,
      dod: '1980',
      nickname: '',
      education: [],
    } as unknown as Person).dod,
  ).toBe('');
  expect(translate('Foto', 'en')).toBe('Photo');
  expect(personSchema.shape.dod.parse(undefined)).toBe('');
});
