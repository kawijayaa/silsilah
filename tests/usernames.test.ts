import { describe, expect, it } from 'vitest';
import { suggestUsername, usernamePattern } from '../src/lib/usernames';
describe('suggestUsername', () => {
  it('builds a valid username from the member name', () => {
    expect(suggestUsername({ name: 'Siti Nurhaliza' }, [])).toBe('siti.nurhaliza');
    expect(suggestUsername({ name: "Zaʼid O'Brien-Lopés" }, [])).toBe('za.id.o.brien.lopes');
  });
  it('avoids usernames that are already taken', () => {
    expect(suggestUsername({ name: 'Siti' }, ['siti', 'Siti2'])).toBe('siti3');
  });
  it('falls back for short or non-Latin names', () => {
    expect(suggestUsername({ name: 'Al' }, [])).toBe('anggota.al');
    expect(suggestUsername({ name: 'محمد', nickname: '' }, [])).toBe('anggota');
    expect(suggestUsername({ name: 'محمد', nickname: 'Mamat' }, [])).toBe('mamat');
  });
  it('always matches the account rule', () => {
    for (const name of ['A'.repeat(80), '...x', 'Ö', '  Budi   Santoso  '])
      expect(suggestUsername({ name }, [])).toMatch(usernamePattern);
  });
});
