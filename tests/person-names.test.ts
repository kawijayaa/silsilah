import { describe, expect, it, test } from 'vitest';
import { keepUntouchedNames, tidyFamilyNames, tidyName } from '../src/lib/person-names';
import { personSchema } from '../src/lib/validation';
import { prepareImport } from '../src/lib/import-family';
import { demoFamily } from '../src/lib/demo-family';
import { reviewProfileRequest, submitProfileRequest } from '../src/lib/profile-requests';
import type { Session } from '../src/lib/types';

describe('names in capitals', () => {
  test.each([
    ['BUDI SANTOSO', 'Budi Santoso'],
    ['  SITI   AMINAH ', 'Siti Aminah'],
    ["NUR'AINI AL-FATIH", "Nur'aini Al-Fatih"],
    ["D'ANGELO", "D'Angelo"],
    ['H. AHMAD BIN UMAR', 'H. Ahmad bin Umar'],
    ['BINTI', 'Binti'],
    ['HJ. SITI BINTI ALI', 'Hj. Siti binti Ali'],
    ['Hj. SITI AMINAH', 'Hj. Siti Aminah'],
    ['BUDI SANTOSO S.Pd', 'Budi Santoso S.Pd'],
    ['BUDI SANTOSO, S.PD., M.SI', 'Budi Santoso, S.Pd., M.Si'],
    ['ANI WIDODO, SH, SE, MBA', 'Ani Widodo, SH, SE, MBA'],
    ['DRS. JOKO, S.IP', 'Drs. Joko, S.IP'],
    ['KH. HASYIM', 'KH. Hasyim'],
    ['RA KARTINI', 'RA Kartini'],
    ['R.A. KARTINI', 'R.A. Kartini'],
    ['MUHAMMAD ALI III', 'Muhammad Ali III'],
    ['MOH. RIZKY A.', 'Moh. Rizky A.'],
    ['BUDI (UDIN)', 'Budi (Udin)'],
    ['ÉLODIE', 'Élodie'],
    ['UDI, ANI', 'Udi, Ani'],
    ['IIN', 'Iin'],
  ])('%s becomes %s', (before, after) => {
    expect(tidyName(before)).toBe(after);
    expect(tidyName(after)).toBe(after);
  });
  test.each([
    'Budi Santoso',
    'McDonald',
    'Muhammad ALI',
    'budi',
    'AJ',
    'MJ',
    'BJH',
    'A.',
    '李',
    '',
  ])('leaves %j alone', (name) => expect(tidyName(name)).toBe(name));
});

const person = () => ({
  name: 'BUDI SANTOSO',
  nickname: 'BUDI',
  nicknames: ['BUDI', 'MJ'],
  gender: 'male',
  dob: '',
  residence: 'DKI JAKARTA',
  education: [],
  occupation: '',
  expertise: [],
  interests: [],
  photo: '',
  biography: '',
  deceased: false,
});
it('tidies names wherever they are entered, and nothing else', () => {
  expect(personSchema.parse(person())).toMatchObject({
    name: 'Budi Santoso',
    nickname: 'Budi',
    nicknames: ['Budi', 'MJ'],
    residence: 'DKI JAKARTA',
  });
  const family = demoFamily();
  const { people } = prepareImport(
    { people: [{ id: 'baru', name: 'SITI AMINAH', nickname: 'SITI' }] },
    family,
    'merge',
  );
  expect(people.at(-1)).toMatchObject({ name: 'Siti Aminah', nickname: 'Siti' });
});

describe('names already recorded', () => {
  const setup = () => {
    const f = demoFamily();
    const p = f.people.find((p) => !p.archived)!;
    Object.assign(p, { name: 'BUDI SANTOSO', nickname: 'BUDI', nicknames: ['BUDI', 'Budi'] });
    const session = {
      username: 'budi',
      userId: 'u1',
      role: 'family',
      personId: p.id,
      memberIds: [p.id],
    } as unknown as Session;
    return { f, p, session };
  };
  it('changes only the members concerned, once', () => {
    const { f, p } = setup();
    const others = structuredClone(f.people.filter((q) => q.id !== p.id));
    const version = p.version;
    expect(tidyFamilyNames(f)).toBe(1);
    expect(p).toMatchObject({
      name: 'Budi Santoso',
      nickname: 'Budi',
      nicknames: ['Budi'],
      version: version + 1,
    });
    expect(f.people.filter((q) => q.id !== p.id)).toEqual(others);
    expect(tidyFamilyNames(f)).toBe(0);
  });
  it('keeps waiting requests approvable', () => {
    const { f, p, session } = setup();
    const request = submitProfileRequest(f, session, p.id, { ...p, name: 'BUDI HARTONO' });
    tidyFamilyNames(f);
    reviewProfileRequest(f, { ...session, role: 'admin' }, request.id, 'approve');
    expect(p.name).toBe('Budi Hartono');
  });
  it('does not propose a new spelling when only another field was edited', () => {
    const { f, p, session } = setup();
    p.nicknames = ['BUDI'];
    const sent = { ...structuredClone(p), occupation: 'Guru' };
    const input = personSchema.parse(sent);
    keepUntouchedNames(input, sent, p);
    const request = submitProfileRequest(f, session, p.id, input);
    expect(request.changes).toEqual({ occupation: 'Guru' });
  });
  it('still lets someone correct the spelling of their own name', () => {
    const { p } = setup();
    const sent = { ...structuredClone(p), name: 'Budi Santoso' };
    const input = personSchema.parse(sent);
    keepUntouchedNames(input, sent, p);
    expect(input.name).toBe('Budi Santoso');
  });
});
