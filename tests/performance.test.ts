import { expect, test } from 'vitest';
import { writeFileSync } from 'node:fs';
const benchmarks: unknown[] = [];
import { demoFamily } from '../src/lib/demo-family';
import { seedFamily } from '../src/lib/seed';
import { summary } from '../src/lib/types';
import { layoutFullTree } from '../src/lib/graph-layout';
import { parentRoutes } from '../src/lib/parent-routes';
import { Kinship } from '../src/lib/kinship';
import { relationAnswer } from '../src/lib/relation-answer';
import { cachedGraph } from '../src/lib/graph-cache';
for (const size of ['realistic', '5000'])
  test(`graph processing and cached responses stay bounded for ${size} members`, () => {
    const family = size === 'realistic' ? demoFamily() : seedFamily(4978);
    const kinship = new Kinship(family);
    const times: Record<string, number> = {};
    const measure = <T>(label: string, fn: () => T) => {
      const start = performance.now();
      const result = fn();
      times[label] = Number((performance.now() - start).toFixed(2));
      return result;
    };
    const graph = measure('labels', () => ({
      parents: family.parents,
      partners: family.partners,
      count: family.people.length,
      shown: family.people.length,
      revision: family.revision,
      people: family.people.map((p) => ({
        ...summary(p),
        generation: kinship.relate('siti', p.id).label,
        level: null,
        levels: [],
      })),
    }));
    const positions = measure('layout', () => layoutFullTree(graph));
    const routes = measure('routes', () => parentRoutes(graph, positions));
    expect(routes.size).toBe(family.parents.length);
    let computes = 0;
    const first = measure('serialize', () =>
      cachedGraph(family, 'perf', () => {
        computes++;
        return graph;
      }),
    );
    const second = measure('cacheHit', () =>
      cachedGraph(family, 'perf', () => {
        throw new Error('Cache miss');
      }),
    );
    expect(first).toBe(second);
    expect(first).not.toContain('data:image/');
    expect(computes).toBe(1);
    measure('relationAnswer', () =>
      relationAnswer(new Kinship(family), 'siti', family.people.at(-1)!.id),
    );
    benchmarks.push({
      members: family.people.length,
      bytes: Buffer.byteLength(first),
      timingsMs: times,
    });
    writeFileSync('/tmp/silsilah-performance.json', JSON.stringify(benchmarks, null, 2));
    expect(times.layout).toBeLessThan(1000);
    expect(times.routes).toBeLessThan(size === 'realistic' ? 150 : 2000);
    expect(times.labels).toBeLessThan(2000);
    expect(times.relationAnswer).toBeLessThan(2000);
  });
