import { expect, it } from 'vitest';
import { formatDate, formatDisplayDate, parseDateInput, formatTimestamp } from '../src/lib/dates';
import { cropRegion } from '../src/lib/image-crop';
it('formats and parses full and historical dates without timezone shifts', () => {
  expect(formatDate('1940-12-31')).toBe('31/12/1940');
  expect(formatDate('1840-02')).toBe('02/1840');
  expect(formatDate('1840')).toBe('1840');
  expect(parseDateInput('29/02/2000')).toBe('2000-02-29');
  expect(parseDateInput('29/02/1900')).toBeNull();
  expect(parseDateInput('31/04/2000')).toBeNull();
  expect(parseDateInput('00/01/2000')).toBeNull();
  expect(parseDateInput('01/00/2000')).toBeNull();
  expect(parseDateInput('01/01/0040')).toBe('0040-01-01');
  expect(parseDateInput('12/1840')).toBe('1840-12');
  expect(parseDateInput('1840')).toBe('1840');
  expect(parseDateInput('1940-12-31')).toBeNull();
  expect(parseDateInput('')).toBe('');
  expect(formatTimestamp('invalid')).toBe('');
});
it('keeps square crops inside landscape and portrait images at every zoom and position', () => {
  for (const [w, h] of [
    [1200, 600],
    [600, 1200],
    [600, 600],
  ])
    for (const zoom of [1, 2, 3])
      for (const x of [-1, 0, 0.5, 1, 2])
        for (const y of [-1, 0, 0.5, 1, 2]) {
          const crop = cropRegion(w, h, zoom, x, y);
          expect(crop.size).toBe(Math.min(w, h) / zoom);
          expect(crop.x).toBeGreaterThanOrEqual(0);
          expect(crop.y).toBeGreaterThanOrEqual(0);
          expect(crop.x + crop.size).toBeLessThanOrEqual(w);
          expect(crop.y + crop.size).toBeLessThanOrEqual(h);
        }
  expect(cropRegion(1200, 600, 1, 1, 0)).toEqual({ x: 600, y: 0, size: 600 });
});

it('display dates use full localized months and preserve historical precision', () => {
  expect(formatDisplayDate('1941-01-02')).toBe('2 Januari 1941');
  expect(formatDisplayDate('1941-01-02', 'en')).toBe('2 January 1941');
  expect(formatDisplayDate('1840-02')).toBe('Februari 1840');
  expect(formatDisplayDate('1840-02', 'en')).toBe('February 1840');
  expect(formatDisplayDate('1840')).toBe('1840');
  expect(formatDisplayDate('')).toBe('');
  expect(formatTimestamp('1941-01-02T12:00:00Z', 'en')).toContain('January');
});
