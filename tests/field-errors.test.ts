import { expect, test } from 'vitest';
import { describeIssues } from '../src/lib/field-errors';
import { translate } from '../src/lib/i18n';
import { importSchema } from '../src/lib/import-family';
import { seedFamily } from '../src/lib/seed';
import { personSchema } from '../src/lib/validation';

const person = seedFamily(0).people[0];
const save = (change: object) =>
  describeIssues(personSchema.safeParse({ ...person, ...change }).error?.issues);
test('validation errors name the field in both languages', () => {
  const cases = [
    [{ phone: '0812/0813' }, 'phone', /telepon/, /phone/],
    [{ expertise: ['a'.repeat(61)] }, 'expertise.0', /keahlian/, /skill/],
    [{ email: 'nope' }, 'email', /email/, /email/],
    [{ dob: '01-01' }, 'dob', /Tanggal lahir/, /birth/],
    [
      { education: [{ institution: '', qualification: '', startYear: '2000', endYear: '1999' }] },
      'education.0.endYear',
      /Tahun akhir/,
      /end year/,
    ],
  ] as const;
  for (const [change, field, indonesian, english] of cases) {
    const result = save(change);
    expect(result.field).toBe(field);
    expect(result.error).toMatch(indonesian);
    expect(translate(result.error, 'en')).toMatch(english);
  }
});
test('import errors say which record is wrong', () => {
  const { error } = importSchema.safeParse({
    people: [
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B', phone: 'x' },
    ],
  });
  const result = describeIssues(error?.issues);
  expect(result).toMatchObject({ field: 'people.1.phone' });
  expect(result.error).toMatch(/^Anggota ke-2: Nomor telepon/);
  expect(translate(result.error, 'en')).toMatch(/^Member 2: The phone number/);
  expect(describeIssues(importSchema.safeParse({}).error?.issues).error).toMatch(/people/);
  expect(describeIssues([]).error).toBe('Periksa kembali isian formulir.');
});
