import { readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import {
  modeFromWord,
  modeWord,
  openedFromWord,
  openedWord,
  upgradeAddress,
  viewAddress,
} from '../src/lib/addresses';
import { treeModes } from '../src/components/family/types';

const upgrade = (query: string) => upgradeAddress(new URLSearchParams(query))?.toString();

test('every view has an Indonesian word that leads back to it', () => {
  for (const mode of treeModes) expect(modeFromWord(modeWord(mode))).toBe(mode);
  expect(modeFromWord('constructor')).toBeUndefined();
  for (const key of ['up:a:b', 'down:x']) expect(openedFromWord(openedWord(key))).toBe(key);
});
test('links from before addresses were in Indonesian become the current form', () => {
  expect(upgrade('tool=relations&ref=naufal&with=alya')).toBe(
    'halaman=hubungan&dari=naufal&dengan=alya',
  );
  expect(
    upgrade('target=siti&ref=adi&mode=branch&depth=3&branch=b1&open=up:siti&open=down:x'),
  ).toBe(
    'fokus=siti&dari=adi&tampilan=cabang&generasi=3&cabang=b1&buka=atas%3Asiti&buka=bawah%3Ax',
  );
  expect(upgrade('halaman=hubungan&acuan=naufal')).toBe('halaman=hubungan&dari=naufal');
  expect(upgrade('person=a%26b')).toBe('fokus=a%26b');
});
test('a current address is never forwarded, so there is no redirect loop', () => {
  const current = viewAddress({
    relations: true,
    compared: 'alya',
    focus: 'siti',
    reference: 'siti',
    mode: 'branch',
    depth: 0,
    branch: 'b',
    opened: ['up:siti'],
  });
  expect(upgradeAddress(current)).toBeNull();
  expect(upgradeAddress(new URLSearchParams())).toBeNull();
  expect(upgradeAddress(new URLSearchParams(upgrade('mode=unknown&tool=x')))).toBeNull();
});
test('every API route has an Indonesian path', () => {
  expect(readdirSync('src/app/api').sort()).toEqual(
    [
      'akses',
      'akses-saya',
      'akun',
      'anggota',
      'cabang',
      'foto',
      'impor',
      'keluarga',
      'kunci-sandi',
      'nama',
      'pemulihan',
      'perangkat',
      'permintaan',
      'sesi',
      'undangan',
    ].sort(),
  );
});
