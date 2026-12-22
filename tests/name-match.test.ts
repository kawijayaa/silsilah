import { expect, test } from 'vitest';
import { findMatches, nameSimilarity } from '../src/lib/name-match';
import { seedFamily } from '../src/lib/seed';

test.each([
  ['Achmad Wiratama', 'Ahmad Wiratama'],
  ['H. Ahmad Wiratama', 'Ahmad Wiratama'],
  ['Siti Nurhalizah', 'Siti Nurhaliza'],
  ['Sitti Nurhaliza', 'Siti Nurhaliza'],
  ['Soekarno', 'Sukarno'],
  ['Moch. Yusuf', 'Muhammad Yusuf'],
  ['Drs. H. Budi Santoso, M.Pd.', 'Budi Santoso'],
  ['Zainal Abidin', 'Zaenal Abidin'],
  ['Wiratama Ahmad', 'Ahmad Wiratama'],
])('%s and %s are the same name', (a, b) => expect(nameSimilarity(a, b)).toBe(3));

test.each([
  ['Budi Wiratama', 'Rudi Wiratama'],
  ['Siti Aminah', 'Siti Aisyah'],
  ['Anggota Uji 1790000000001', 'Anggota Uji 1790000000002'],
  ['Rina', 'Rini'],
])('%s and %s are different people', (a, b) => expect(nameSimilarity(a, b)).toBe(0));

test('matches weigh the year, the gender and the relatives already named', () => {
  const f = seedFamily(0);
  const siti = f.people.find((p) => p.id === 'siti')!;
  const year = Number(siti.dob.slice(0, 4));
  const ids = (entered: Parameters<typeof findMatches>[1], exclude?: string[]) =>
    findMatches(f, entered, exclude).map((match) => match.person.id);
  expect(ids({ name: 'Sitti Nurhalizah' })).toContain('siti');
  expect(ids({ name: siti.name, dob: String(year + 1) })).toContain('siti');
  expect(ids({ name: siti.name, dob: String(year + 20) })).not.toContain('siti');
  expect(ids({ name: siti.name, dob: String(year + 4) })).not.toContain('siti');
  expect(ids({ name: siti.name, dob: String(year + 4), dobApprox: true })).toContain('siti');
  expect(ids({ name: siti.name, gender: 'male' })).not.toContain('siti');
  expect(ids({ name: siti.name }, ['siti'])).not.toContain('siti');
  // A first name on its own is only a hint once the year agrees.
  expect(ids({ name: 'Siti' })).not.toContain('siti');
  expect(ids({ name: 'Siti', dob: String(year) })).toContain('siti');
  expect(findMatches(f, { name: siti.name })[0].parents.length).toBeGreaterThan(0);
});
