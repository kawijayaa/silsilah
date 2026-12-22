import { expect, it } from 'vitest';
import { describeIssues } from '../src/lib/field-errors';
import { prepareImport } from '../src/lib/import-family';
import { submitProfileRequest, reviewProfileRequest } from '../src/lib/profile-requests';
import { seedFamily } from '../src/lib/seed';
import type { Session } from '../src/lib/types';
import { personSchema } from '../src/lib/validation';

const {
  id: _id,
  archived: _archived,
  ...siti
} = seedFamily(0).people.find((p) => p.id === 'siti')!;
const session = {
  role: 'family',
  username: 'siti',
  userId: 'u1',
  personId: 'siti',
  memberIds: ['siti'],
} as Session;
const admin = { role: 'admin', username: 'admin' } as Session;

it('accepts 1–30, treats empty as cleared and leaves an absent value absent', () => {
  expect(personSchema.parse({ ...siti, birthOrder: 2 }).birthOrder).toBe(2);
  for (const empty of ['', null])
    expect(personSchema.parse({ ...siti, birthOrder: empty }).birthOrder).toBeNull();
  expect('birthOrder' in personSchema.parse(siti)).toBe(false);
  for (const invalid of [0, 31, 1.5, '2']) {
    const result = personSchema.safeParse({ ...siti, birthOrder: invalid });
    expect(result.success).toBe(false);
    expect(describeIssues(result.error!.issues as []).error).toBe(
      'Urutan kelahiran harus berupa angka 1 sampai 30.',
    );
  }
});
it('proposes setting and clearing it, but never a change nobody made', () => {
  const f = seedFamily(0);
  const submit = (change: object) => {
    const person = f.people.find((p) => p.id === 'siti')!;
    return submitProfileRequest(
      f,
      session,
      'siti',
      personSchema.parse({
        ...siti,
        version: person.version,
        birthOrder: person.birthOrder,
        ...change,
      }),
    );
  };
  expect(() => submit({})).toThrow('Belum ada perubahan profil.');
  expect(() => submit({ birthOrder: '' })).toThrow('Belum ada perubahan profil.');
  const set = submit({ birthOrder: 2 });
  expect(set.changes).toEqual({ birthOrder: 2 });
  reviewProfileRequest(f, admin, set.id, 'approve');
  expect(f.people.find((p) => p.id === 'siti')!.birthOrder).toBe(2);
  // Requests are stored as JSON, which must not lose a cleared value.
  const cleared = submit({ birthOrder: '' });
  expect(JSON.parse(JSON.stringify(cleared.changes))).toEqual({ birthOrder: null });
  reviewProfileRequest(f, admin, cleared.id, 'approve');
  expect(f.people.find((p) => p.id === 'siti')!.birthOrder).toBeNull();
});
it('round-trips through import and leaves older files unchanged', () => {
  const people = prepareImport(
    {
      people: [
        { id: 'a', name: 'A', birthOrder: 3 },
        { id: 'b', name: 'B' },
      ],
    },
    seedFamily(0),
    'replace',
  ).people;
  expect(people[0].birthOrder).toBe(3);
  expect('birthOrder' in people[1]).toBe(false);
});
