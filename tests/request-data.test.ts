import { expect, it } from 'vitest';
import { scopedFamilyRead, withRequestData } from '../src/lib/request-data';
import { seedFamily } from '../src/lib/seed';
it('deduplicates concurrent snapshot reads within a request and isolates later requests', async () => {
  let reads = 0;
  const load = async () => {
    reads++;
    return seedFamily(0);
  };
  const request = withRequestData(async () => {
    const [a, b] = await Promise.all([scopedFamilyRead(load), scopedFamilyRead(load)]);
    expect(a).toBe(b);
    return a;
  });
  const first = await request();
  expect(reads).toBe(1);
  expect(await request()).not.toBe(first);
  expect(reads).toBe(2);
});
it('bypasses cached snapshots for mutations and retries', async () => {
  let reads = 0;
  const load = async () => {
    reads++;
    return seedFamily(0);
  };
  await withRequestData(async () => {
    const cached = await scopedFamilyRead(load);
    expect(await scopedFamilyRead(load, true)).not.toBe(cached);
    expect(await scopedFamilyRead(load, true)).not.toBe(cached);
  })();
  expect(reads).toBe(3);
});
