import { expect, it } from 'vitest';
import {
  educationYears,
  normalizePerson,
  sortEducation,
  whatsappNumber,
} from '../src/lib/profile-fields';
import { personSchema } from '../src/lib/validation';
import { seedFamily } from '../src/lib/seed';
it('preserves legacy education and sorts newer studies first', () => {
  const records = sortEducation([
    { institution: 'School', qualification: 'SMA', years: '1990–1993' },
    { institution: 'University', qualification: 'S1 Teknik', years: '1993–1997' },
  ]);
  expect(records[0]).toMatchObject({
    institution: 'University',
    level: 'S1',
    startYear: '1993',
    endYear: '1997',
  });
  expect(records[1].years).toBe('1990–1993');
});
it('retains preferred nicknames and deduplicates aliases while migrating legacy members', () => {
  const p = seedFamily(0).people[0];
  const normalized = normalizePerson({
    ...p,
    nickname: 'Preferred',
    nicknames: ['Alias', 'Alias'],
  });
  expect(normalized.nicknames).toEqual(['Alias', 'Preferred']);
  expect(normalized.email).toBe('');
  expect(normalized.socialLinks).toEqual([]);
});

it('accepts education with unknown years or level but rejects reversed years', () => {
  const save = (record: object) =>
    personSchema.parse({
      ...seedFamily(0).people[0],
      education: [{ institution: 'SDN 1', qualification: '', ...record }],
    }).education[0];
  expect(save({ level: 'SD' })).toMatchObject({ level: 'SD', startYear: '', endYear: '' });
  expect(save({})).toMatchObject({ level: '' });
  expect(educationYears(save({ startYear: '1980' }))).toBe('1980–…');
  expect(educationYears(save({ endYear: '1986' }))).toBe('…–1986');
  expect(educationYears(save({}))).toBe('');
  expect(() => save({ startYear: '2000', endYear: '1999' })).toThrow();
});
it('gives WhatsApp numbers a country code', () => {
  expect(whatsappNumber('0812-3456-789')).toBe('628123456789');
  expect(whatsappNumber('+62 812 3456 789')).toBe('628123456789');
  expect(whatsappNumber('62812 3456 789')).toBe('628123456789');
  expect(whatsappNumber('0044 20 7946 0000')).toBe('442079460000');
});
