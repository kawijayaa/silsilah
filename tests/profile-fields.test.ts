import { expect, it } from 'vitest';
import { normalizePerson, sortEducation } from '../src/lib/profile-fields';
import { personSchema, validateEducation } from '../src/lib/validation';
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

it('requires education level and both years for API writes while still reading legacy data', () => {
  const record = {
    institution: 'University',
    qualification: 'Engineering',
    years: '',
    level: 'S1',
    startYear: '2000',
    endYear: '2004',
  };
  expect(() => validateEducation([record])).not.toThrow();
  expect(() => validateEducation([{ ...record, startYear: '' }])).toThrow();
  expect(() => validateEducation([{ ...record, endYear: '' }])).toThrow();
  expect(() => validateEducation([{ ...record, level: '' }])).toThrow();
  expect(() =>
    personSchema.parse({ ...seedFamily(0).people[0], education: [{ ...record, endYear: '1999' }] }),
  ).toThrow();
});
