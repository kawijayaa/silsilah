import { describe, expect, it } from 'vitest';
import { prepareImport, optimizeImportPhotos } from '../src/lib/import-family';
import { seedFamily } from '../src/lib/seed';
import { visiblePeople } from '../src/lib/kinship';
import { translate } from '../src/lib/i18n';
import { assertParentLink } from '../src/lib/validation';
const fixture = () => ({
  people: [
    { id: 'import-parent', name: 'Grandparent', dob: '1920' },
    { id: 'import-child', name: 'Child', dob: '1950' },
  ],
  parents: [{ parent: 'import-parent', child: 'import-child', type: 'biological' }],
  partners: [],
});
describe('atomic JSON import preparation', () => {
  it('merges sparse profiles and relationships without altering access or the input', () => {
    const family = seedFamily(0),
      previous = JSON.stringify(family);
    const imported = prepareImport(fixture(), family, 'merge');
    expect(imported.people.length).toBe(family.people.length + 2);
    expect(imported.people.at(-1)).toMatchObject({
      gender: 'unknown',
      archived: false,
      version: 1,
      photo: '',
    });
    expect(imported.parents.at(-1)?.id).toBeTruthy();
    expect(JSON.stringify(family)).toBe(previous);
    expect(imported).not.toHaveProperty('viewerEpoch');
  });
  it('validates backups in replacement mode and rejects reused IDs in merge mode', () => {
    const family = seedFamily(0);
    expect(prepareImport(family, family, 'replace').people).toHaveLength(family.people.length);
    expect(() => prepareImport(family, family, 'merge')).toThrow('duplikat');
  });
  it('rejects cycles, dangling references, self links, duplicate links and invalid dates', () => {
    const family = seedFamily(0),
      data = fixture();
    expect(() =>
      prepareImport(
        {
          ...data,
          parents: [
            ...data.parents,
            { parent: 'import-child', child: 'import-parent', type: 'biological' },
          ],
        },
        family,
        'merge',
      ),
    ).toThrow('lingkaran');
    expect(() =>
      prepareImport(
        { ...data, parents: [{ parent: 'missing', child: 'import-child' }] },
        family,
        'merge',
      ),
    ).toThrow('tidak ada');
    expect(() =>
      prepareImport(
        { ...data, partners: [{ a: 'import-child', b: 'import-child' }] },
        family,
        'merge',
      ),
    ).toThrow('diri sendiri');
    expect(() =>
      prepareImport({ ...data, parents: [...data.parents, ...data.parents] }, family, 'merge'),
    ).toThrow('sudah ada');
    expect(() =>
      prepareImport({ people: [{ id: 'bad', name: 'Bad', dob: '2001-02-29' }] }, family, 'merge'),
    ).toThrow('Tanggal');
  });
  it('rejects contradictory parents that are added, but restores and keeps those already recorded', () => {
    const family = seedFamily(0),
      person = { id: 'third', name: 'Third' };
    const merge = (parents: object[]) =>
      prepareImport({ people: [person], parents }, family, 'merge');
    expect(() => merge([{ parent: 'third', child: 'siti' }])).toThrow('dua orang tua biologis');
    expect(() => merge([{ parent: 'third', child: 'siti', type: 'adoptive' }])).not.toThrow();
    expect(() => merge([{ parent: 'rahmat', child: 'siti', type: 'adoptive' }])).toThrow(
      'sudah dicatat',
    );
    family.people.push({ ...family.people[0], ...person });
    family.parents.push(
      { id: 'old-1', parent: 'third', child: 'siti', type: 'biological' },
      { id: 'old-2', parent: 'rahmat', child: 'siti', type: 'adoptive' },
    );
    expect(prepareImport(family, family, 'replace').parents).toEqual(family.parents);
    expect(
      prepareImport({ people: [{ id: 'new', name: 'New' }] }, family, 'merge').parents,
    ).toEqual(family.parents);
    expect(() => assertParentLink(family, 'budi', 'siti', 'adoptive')).not.toThrow();
    expect(() => assertParentLink(family, 'budi', 'siti', 'biological')).toThrow();
  });
  it('rejects malformed imported photos before committing any data', async () => {
    const family = seedFamily(0),
      data = fixture();
    const candidate = prepareImport(
      {
        ...data,
        people: [{ ...data.people[0], photo: 'data:image/png;base64,YmFk' }, data.people[1]],
      },
      family,
      'merge',
    );
    await expect(optimizeImportPhotos(candidate, new Set(['import-parent']))).rejects.toThrow(
      'Foto',
    );
  });
});
describe('full tree and localized genealogy', () => {
  it('includes all active members and disconnected branches without a neighborhood cap', () => {
    const family = seedFamily(5000);
    family.people[0].archived = true;
    const all = visiblePeople(family, 'missing', 'all', 2);
    expect(all.ids.size).toBe(family.people.filter((p) => !p.archived).length);
    expect(all.truncated).toBe(false);
    expect(visiblePeople(family, 'siti', 'nearby', 1).ids.size).toBeLessThan(all.ids.size);
  });
  it('translates generation levels and composed relationships without translating names', () => {
    expect(translate('5 generasi di atas', 'en')).toBe('5 generations above');
    expect(translate('Sepupu pertama, berbeda 2 generasi (melalui adopsi)', 'en')).toBe(
      'First cousin, 2 generations removed (through adoption)',
    );
    expect(translate('Siti Nurhaliza', 'en')).toBe('Siti Nurhaliza');
    expect(translate('Buka profil Siti Nurhaliza', 'en')).toBe('Open profile of Siti Nurhaliza');
    expect(translate('Silsilah keluarga', 'id')).toBe('Silsilah keluarga');
  });
});
