import { afterEach, expect, test, vi } from 'vitest';
import { seedFamily } from '../src/lib/seed';
import { sessionValid } from '../src/lib/auth';
import { readFamily, mutateFamily } from '../src/lib/store';

const database = vi.hoisted(() => ({ client: undefined as unknown }));
vi.mock('../src/lib/supabase', () => ({ databaseClient: () => database.client }));
afterEach(() => vi.unstubAllEnvs());

function setup() {
  vi.stubEnv('SUPABASE_URL', 'https://example.invalid');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-only');
  const state = { family: seedFamily(0), probes: 0, snapshots: 0, offline: false };
  database.client = {
    from: () => {
      let column = '',
        update: { data: typeof state.family; version: number } | undefined;
      let expected: number | undefined;
      const result = async () => {
        if (state.offline) return { data: null, error: { message: 'offline' } };
        if (update) {
          if (expected !== state.family.revision) return { data: [], error: null };
          state.family = structuredClone(update.data);
          return { data: [{ id: 1 }], error: null };
        }
        if (column === 'version') {
          state.probes++;
          return { data: { version: state.family.revision }, error: null };
        }
        state.snapshots++;
        return { data: { data: structuredClone(state.family) }, error: null };
      };
      const query = {
        select: (value: string) => {
          column = value;
          return query;
        },
        eq: (name: string, value: number) => {
          if (name === 'version') expected = value;
          return query;
        },
        update: (value: typeof update) => {
          update = value;
          return query;
        },
        maybeSingle: result,
        then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
          result().then(resolve, reject),
      };
      return query;
    },
  };
  return state;
}

test('hosted reads probe live revision on every request without retransferring photos', async () => {
  const state = setup();
  state.family.people[0].photo = `data:image/webp;base64,${'A'.repeat(1000000)}`;
  const first = await readFamily();
  for (let i = 0; i < 30; i++) expect(await readFamily()).toBe(first);
  expect(state.probes).toBe(30);
  expect(state.snapshots).toBe(1);
  state.family.revision++;
  state.family.viewerEpoch++;
  const revoked = await readFamily();
  expect(revoked).not.toBe(first);
  expect(
    sessionValid(
      { role: 'family', epoch: first.viewerEpoch, id: 'viewer' } as Parameters<
        typeof sessionValid
      >[0],
      revoked,
    ),
  ).toBe(false);
  expect(state.snapshots).toBe(2);
  state.offline = true;
  await expect(readFamily()).rejects.toThrow('Penyimpanan belum tersedia');
});

test('hosted concurrent reads share a cold snapshot and writes publish only after commit', async () => {
  const state = setup();
  const values = await Promise.all(Array.from({ length: 20 }, () => readFamily()));
  expect(state.snapshots).toBe(1);
  expect(values.every((value) => value === values[0])).toBe(true);
  await mutateFamily((family) => {
    family.people[0].name = 'Updated';
  });
  expect((await readFamily()).people[0].name).toBe('Updated');
  expect(state.snapshots).toBe(2); // Fresh write base, then the committed snapshot is reused.
  expect(values[0].people[0].name).not.toBe('Updated');
});
