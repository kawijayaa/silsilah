import { expect, test } from 'vitest';
import { explainPath, stepTerm } from '../src/lib/relation-explain';

test('path steps use gendered terms and read as plain sentences', () => {
  const people = [
    { name: 'Siti', gender: 'female' as const },
    { name: 'Hasan', gender: 'male' as const },
    { name: 'Rizky', gender: 'unknown' as const },
  ];
  expect(stepTerm('orang tua', 'male')).toBe('ayah');
  expect(stepTerm('pasangan', 'female', 'en')).toBe('wife');
  expect(stepTerm('wali', 'female')).toBe('wali');
  expect(explainPath(people, ['orang tua', 'anak'])).toEqual([
    { subject: 'Hasan', link: 'adalah ayah', object: 'Siti' },
    { subject: 'Rizky', link: 'adalah anak', object: 'Hasan' },
  ]);
  expect(explainPath(people, ['orang tua', 'anak'], 'en')[0]).toEqual({
    subject: 'Hasan',
    link: 'is the father of',
    object: 'Siti',
  });
  // A malformed result with extra steps never reads past the people list.
  expect(explainPath(people.slice(0, 2), ['orang tua', 'anak'])).toHaveLength(1);
});
