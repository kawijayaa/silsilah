import { readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { databaseClient } from './supabase';
import { dataDir, hosted, openSqlite, readOnly } from './storage';
import { RevisionCache } from './revision-cache';
import { timed } from './request-data';
import { demoFamily } from './demo-family';
import { seedFamily } from './seed';
import type { Family } from './types';
import { scopedFamilyRead } from './request-data';
import { updateBranchMembership } from './branches';
import { normalizePerson } from './profile-fields';
function normalizeFamily(f: Family): Family {
  return updateBranchMembership({
    ...f,
    branches: f.branches || [],
    people: f.people.map(normalizePerson),
  });
}
export const writable = () => !readOnly();
export const storageLabel = () =>
  hosted() ? 'Supabase' : readOnly() ? 'Demo tanpa penyimpanan' : 'Penyimpanan lokal';
function initialFamily(): Family {
  return process.env.NODE_ENV === 'production'
    ? { ...seedFamily(0), people: [], parents: [], partners: [], audit: [] }
    : process.env.SILSILAH_SYNTHETIC_DEMO === 'true'
      ? demoFamily()
      : seedFamily();
}
let snapshot:
  { client: ReturnType<typeof databaseClient>; cache: RevisionCache<Family> } | undefined;
function snapshotCache() {
  const c = databaseClient();
  if (snapshot?.client !== c) snapshot = { client: c, cache: new RevisionCache((f) => f.revision) };
  return snapshot!.cache;
}
export function readFamily(fresh = false): Promise<Family> {
  return scopedFamilyRead(() => loadFamily(fresh), fresh);
}
async function loadFamily(fresh = false): Promise<Family> {
  if (hosted()) {
    const c = databaseClient();
    if (!fresh) {
      const cache = snapshotCache();
      // Cold instances need the data anyway; avoid an extra database round trip.
      if (!cache.populated) return cache.read(-1, () => loadFamily(true));
      const { data: head, error: headError } = await timed('db_revision', () =>
        c.from('family_data').select('version').eq('id', 1).maybeSingle(),
      );
      if (headError) throw new Error('Penyimpanan belum tersedia. Periksa konfigurasi Supabase.');
      if (head) return cache.read(head.version, () => loadFamily(true));
    }
    const { data, error } = await timed('db_snapshot', () =>
      c.from('family_data').select('data').eq('id', 1).maybeSingle(),
    );
    if (error) throw new Error('Penyimpanan belum tersedia. Periksa konfigurasi Supabase.');
    if (data) {
      const family = normalizeFamily(data.data as Family);
      snapshotCache().remember(family);
      return family;
    }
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
    const family = normalizeFamily(row.data as Family);
    snapshotCache().remember(family);
    return family;
  }
  if (readOnly()) throw new Error('Penyimpanan belum tersedia.');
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
      updateBranchMembership(family);
      family.revision = revision + 1;
      const { data, error } = await databaseClient()
        .from('family_data')
        .update({ data: family, version: family.revision })
        .eq('id', 1)
        .eq('version', revision)
        .select('id');
      if (error) throw new Error('Perubahan tidak dapat disimpan.');
      if (data?.length) {
        snapshotCache().remember(family);
        return result;
      }
    }
    throw new Error('Data sedang diubah pengelola lain. Silakan coba lagi.');
  }
  return withWriteLock(async () => {
    const family = structuredClone(await readFamily(true)),
      result = change(family);
    updateBranchMembership(family);
    family.revision++;
    const temp = path.join(dataDir(), `family-${crypto.randomUUID()}.tmp`);
    await writeFile(temp, JSON.stringify(family), { mode: 0o600 });
    await rename(temp, path.join(dataDir(), 'family.json'));
    return result;
  });
}
/** SQLite holds the lock, so the operating system releases it if the process dies. */
async function withWriteLock<T>(write: () => Promise<T>): Promise<T> {
  const lock = await openSqlite('write-lock.sqlite');
  try {
    for (let attempt = 0; ; attempt++) {
      try {
        lock.exec('PRAGMA busy_timeout=0; BEGIN IMMEDIATE');
        break;
      } catch (error) {
        if (!/locked|busy/i.test((error as Error).message)) throw error;
        if (attempt >= 100) throw new Error('Penyimpanan sedang digunakan. Silakan coba lagi.');
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    }
    return await write();
  } finally {
    lock.close();
  }
}
