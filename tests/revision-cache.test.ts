import { expect, test, vi } from 'vitest';
import { RevisionCache } from '../src/lib/revision-cache';
import { cachedGraph } from '../src/lib/graph-cache';
import { seedFamily } from '../src/lib/seed';
import { timed, withRequestData } from '../src/lib/request-data';

test('unchanged revisions reuse snapshots; edits and revocations require a new snapshot', async () => {
  const cache = new RevisionCache<{ revision: number; viewerEpoch: number }>((f) => f.revision);
  const load = vi.fn(async () => ({ revision: 1, viewerEpoch: 0 }));
  const first = await cache.read(1, load);
  for (let i = 0; i < 30; i++) expect(await cache.read(1, load)).toBe(first);
  expect(load).toHaveBeenCalledTimes(1);
  const revoked = await cache.read(2, async () => ({ revision: 2, viewerEpoch: 1 }));
  expect(revoked.viewerEpoch).toBe(1);
  expect(await cache.read(2, load)).toBe(revoked);
});

test('concurrent cold reads share a snapshot load; failures are retried', async () => {
  const cache = new RevisionCache<{ revision: number }>((f) => f.revision);
  const load = vi.fn(async () => ({ revision: 1 }));
  const values = await Promise.all(Array.from({ length: 30 }, () => cache.read(1, load)));
  expect(load).toHaveBeenCalledTimes(1);
  expect(values.every((value) => value === values[0])).toBe(true);
  await expect(
    cache.read(2, async () => {
      throw new Error('offline');
    }),
  ).rejects.toThrow('offline');
  expect(await cache.read(2, async () => ({ revision: 2 }))).toEqual({ revision: 2 });
});

test('a slow old read cannot replace a newer committed revision', async () => {
  const cache = new RevisionCache<{ revision: number }>((f) => f.revision);
  let finish!: (f: { revision: number }) => void;
  const pending = cache.read(
    1,
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await Promise.resolve();
  const committed = { revision: 2 };
  cache.remember(committed);
  finish({ revision: 1 });
  await pending;
  const load = vi.fn(async () => ({ revision: 2 }));
  expect(await cache.read(2, load)).toBe(committed);
  expect(load).not.toHaveBeenCalled();
});

test('graph cache bounds variants and never reuses results for another snapshot', () => {
  const family = seedFamily(0),
    compute = vi.fn(() => ({ revision: 1 }));
  expect(cachedGraph(family, 'reference', compute)).toBe('{"revision":1}');
  cachedGraph(family, 'reference', compute);
  expect(compute).toHaveBeenCalledTimes(1);
  for (let i = 0; i < 8; i++) cachedGraph(family, String(i), compute);
  cachedGraph(family, 'reference', compute);
  expect(compute).toHaveBeenCalledTimes(10);
  cachedGraph(structuredClone(family), 'reference', compute);
  expect(compute).toHaveBeenCalledTimes(11);
});

test('request timing diagnostics are isolated and do not contain private data', async () => {
  const handler = withRequestData(async (name: string) => {
    await timed(name, async () => null);
    return new Response('ok');
  });
  const [a, b] = await Promise.all([handler('db_revision'), handler('graph')]);
  expect(a.headers.get('server-timing')).toMatch(/db_revision;dur=[\d.]+, request;dur=/);
  expect(a.headers.get('server-timing')).not.toContain('graph');
  expect(b.headers.get('server-timing')).not.toContain('db_revision');
});
