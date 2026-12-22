import { writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { demoFamily } from '../src/lib/demo-family';
import { seedFamily } from '../src/lib/seed';
import type { Family } from '../src/lib/types';
import { allViews, auditRoutes, visibleGraph } from './graph-routing-audit';

/** Set GRAPH_AUDIT=full to check every reference, view and depth (a few minutes). */
const full = process.env.GRAPH_AUDIT === 'full';

function audit(family: Family) {
  const people = family.people.filter((person) => !person.archived);
  const failures = new Map<string, string[]>();
  let layouts = 0;
  let lines = 0;
  const check = (
    reference: string,
    focus: string,
    view: (typeof allViews)[number],
    branch?: string,
  ) => {
    const result = auditRoutes(visibleGraph(family, focus, view, branch, reference), reference);
    layouts++;
    lines += result.count;
    for (const { rule, detail } of result.violations) {
      const list = failures.get(rule) || [];
      if (list.length < 5)
        list.push(
          `ref ${reference} focus ${focus} ${view.mode}/${view.depth} ${branch || ''}: ${detail}`,
        );
      failures.set(rule, list);
    }
  };
  people.forEach((person, index) => {
    if (!full && index % 25) return;
    for (const view of allViews) {
      check(person.id, person.id, view);
      // Viewing someone else's neighbourhood with this person as the reference.
      if (full && view.mode !== 'all')
        check(person.id, people[(index * 37 + view.depth * 11 + 1) % people.length].id, view);
    }
    if (full || index % 100 === 0)
      for (const branch of family.branches || [])
        check(person.id, person.id, allViews[0], branch.id);
  });
  return { layouts, lines, people: people.length, failures: Object.fromEntries(failures) };
}

test.each([
  ['demo family', demoFamily],
  ['test family', () => seedFamily()],
])(
  'connections stay readable for %s across references, views and depths',
  (name, load) => {
    const result = audit(load());
    if (process.env.GRAPH_AUDIT_OUT)
      writeFileSync(
        `${process.env.GRAPH_AUDIT_OUT}/${name.split(' ')[0]}.json`,
        JSON.stringify(result, null, 1),
      );
    expect(result.failures).toEqual({});
  },
  full ? 1_800_000 : 60_000,
);
