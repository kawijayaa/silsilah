import { AsyncLocalStorage } from 'node:async_hooks';
import type { Family } from './types';
const scope = new AsyncLocalStorage<{ family?: Promise<Family> }>();
/** Deduplicate snapshot reads only within one request; never reuse auth across requests. */
export function withRequestData<TArgs extends unknown[], T>(
  handler: (...args: TArgs) => Promise<T>,
) {
  return (...args: TArgs) => scope.run({}, () => handler(...args));
}
export function scopedFamilyRead(load: () => Promise<Family>, fresh = false) {
  const current = scope.getStore();
  if (!current || fresh) return load();
  return (current.family ||= load());
}
