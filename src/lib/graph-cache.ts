import type { Family } from './types';
// Old revisions are collected with their snapshot. Bound reference/filter variants
// so searching through many relatives cannot retain unlimited graph responses.
const graphs = new WeakMap<Family, Map<string, string>>();
export function cachedGraph(family: Family, key: string, compute: () => unknown): string {
  let entries = graphs.get(family);
  if (!entries) graphs.set(family, (entries = new Map()));
  const hit = entries.get(key);
  if (hit !== undefined) {
    entries.delete(key);
    entries.set(key, hit);
    return hit;
  }
  const value = JSON.stringify(compute());
  entries.set(key, value);
  if (entries.size > 8) entries.delete(entries.keys().next().value!);
  return value;
}
