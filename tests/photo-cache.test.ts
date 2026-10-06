import { expect, test, vi } from 'vitest';
import { PhotoCache } from '../src/lib/photo-cache';

test('coalesces concurrent downloads and expires cached image bytes', async () => {
  let now = 0;
  const cache = new PhotoCache(10, 2, 100, () => now);
  const load = vi.fn(async () => Buffer.from('photo'));
  const values = await Promise.all(Array.from({ length: 20 }, () => cache.read('a', load)));
  expect(values.every((value) => value.equals(Buffer.from('photo')))).toBe(true);
  expect(load).toHaveBeenCalledTimes(1);
  now = 99;
  await cache.read('a', load);
  expect(load).toHaveBeenCalledTimes(1);
  now = 100;
  await cache.read('a', load);
  expect(load).toHaveBeenCalledTimes(2);
});
test('bounds bytes and entries using least recently used eviction', async () => {
  const cache = new PhotoCache(8, 2);
  const load = vi.fn(async () => Buffer.from('1234'));
  await cache.read('a', load);
  await cache.read('b', load);
  await cache.read('a', load);
  await cache.read('c', load);
  await cache.read('a', load);
  expect(load).toHaveBeenCalledTimes(3);
  await cache.read('b', load);
  expect(load).toHaveBeenCalledTimes(4);
  const oversized = vi.fn(async () => Buffer.alloc(9));
  await cache.read('large', oversized);
  await cache.read('large', oversized);
  expect(oversized).toHaveBeenCalledTimes(2);
});
test('does not retain failed downloads', async () => {
  const cache = new PhotoCache();
  const load = vi
    .fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue(Buffer.from('ok'));
  await expect(cache.read('a', load)).rejects.toThrow('offline');
  expect((await cache.read('a', load)).toString()).toBe('ok');
  expect(load).toHaveBeenCalledTimes(2);
});
