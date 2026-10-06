import { AsyncLocalStorage } from 'node:async_hooks';
import type { Family } from './types';
const scope = new AsyncLocalStorage<{ family?: Promise<Family>; timings: string[] }>();
/** Deduplicate snapshot reads only within one request; never reuse auth across requests. */
export function withRequestData<TArgs extends unknown[], T>(
  handler: (...args: TArgs) => Promise<T>,
) {
  return (...args: TArgs) =>
    scope.run({ timings: [] }, async () => {
      const start = performance.now();
      const result = await handler(...args);
      if (result instanceof Response) {
        const timings = scope.getStore()!.timings;
        result.headers.set(
          'Server-Timing',
          [...timings, `request;dur=${(performance.now() - start).toFixed(1)}`].join(', '),
        );
      }
      return result;
    });
}
export async function timed<T>(name: string, operation: () => PromiseLike<T>): Promise<T> {
  const start = performance.now();
  try {
    return await operation();
  } finally {
    scope.getStore()?.timings.push(`${name};dur=${(performance.now() - start).toFixed(1)}`);
  }
}
export function scopedFamilyRead(load: () => Promise<Family>, fresh = false) {
  const current = scope.getStore();
  if (!current || fresh) return load();
  return (current.family ||= load());
}
