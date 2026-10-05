import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { seedFamily } from './seed';
import type { Family } from './types';
import { scopedFamilyRead } from './request-data';
import { normalizePerson } from './profile-fields';
function normalizeFamily(f: Family): Family {
  return { ...f, people: f.people.map(normalizePerson) };
}
const dataDir = () => process.env.SILSILAH_DATA_DIR || path.join(process.cwd(), '.data');
const hosted = () => !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
export const writable = () => !(process.env.VERCEL || process.env.NETLIFY) || hosted();
export const storageLabel = () =>
  hosted()
    ? 'Supabase'
    : process.env.VERCEL || process.env.NETLIFY
      ? 'Demo tanpa penyimpanan'
      : 'Penyimpanan lokal';
function initialFamily(): Family {
  return process.env.NODE_ENV === 'production'
    ? { ...seedFamily(0), people: [], parents: [], partners: [], audit: [] }
    : seedFamily();
}
function client() {
  return createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
export function readFamily(fresh = false): Promise<Family> {
  return scopedFamilyRead(loadFamily, fresh);
}
async function loadFamily(): Promise<Family> {
  if (hosted()) {
    const c = client();
    const { data, error } = await c.from('family_data').select('data').eq('id', 1).maybeSingle();
    if (error) throw new Error('Penyimpanan belum tersedia. Periksa konfigurasi Supabase.');
    if (data) return normalizeFamily(data.data as Family);
    const initial = initialFamily();
    const { error: insertError } = await c
      .from('family_data')
      .upsert(
        { id: 1, version: initial.revision, data: initial },
        { onConflict: 'id', ignoreDuplicates: true },
      );
    if (insertError) throw new Error('Tidak dapat menyiapkan data contoh.');
    const { data: row, error: rowError } = await c
      .from('family_data')
      .select('data')
      .eq('id', 1)
      .single();
    if (rowError) throw new Error('Tidak dapat membaca data keluarga.');
    return normalizeFamily(row.data as Family);
  }
  if (process.env.VERCEL || process.env.NETLIFY) throw new Error('Penyimpanan belum tersedia.');
  try {
    return normalizeFamily(JSON.parse(await readFile(path.join(dataDir(), 'family.json'), 'utf8')));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    return initialFamily();
  }
}
export async function mutateFamily<T>(change: (family: Family) => T): Promise<T> {
  if (!writable()) throw new Error('Hubungkan Supabase untuk menyimpan perubahan.');
  if (hosted()) {
    for (let i = 0; i < 5; i++) {
      const family = structuredClone(await readFamily(true)),
        revision = family.revision,
        result = change(family);
      family.revision = revision + 1;
      const { data, error } = await client()
        .from('family_data')
        .update({ data: family, version: family.revision })
        .eq('id', 1)
        .eq('version', revision)
        .select('id');
      if (error) throw new Error('Perubahan tidak dapat disimpan.');
      if (data?.length) return result;
    }
    throw new Error('Data sedang diubah pengelola lain. Silakan coba lagi.');
  }
  await mkdir(dataDir(), { recursive: true, mode: 0o700 });
  const lock = path.join(dataDir(), 'write.lock');
  let locked = false;
  for (let i = 0; i < 100; i++) {
    try {
      await mkdir(lock);
      locked = true;
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      await new Promise((r) => setTimeout(r, 50));
    }
  }
  if (!locked) throw new Error('Penyimpanan sedang digunakan. Silakan coba lagi.');
  try {
    const family = structuredClone(await readFamily(true)),
      result = change(family);
    family.revision++;
    const temp = path.join(dataDir(), `family-${crypto.randomUUID()}.tmp`);
    await writeFile(temp, JSON.stringify(family), { mode: 0o600 });
    await rename(temp, path.join(dataDir(), 'family.json'));
    return result;
  } finally {
    await rm(lock, { recursive: true, force: true });
  }
}
