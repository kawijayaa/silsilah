import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { databaseClient } from './supabase';
import { HttpError } from './http';
import { isStoredPhoto, photoPath } from './photo-reference';
import type { Family, Person, Session } from './types';
import { PhotoCache } from './photo-cache';
import { readSharedPhoto, saveSharedPhoto } from './shared-photo-cache';
import { isRequestOwner } from './profile-requests';
import { hosted } from './storage';
import { timed } from './request-data';

export const PHOTO_BUCKET = 'family-photos';
const digest = (data: Buffer) => createHash('sha256').update(data).digest('hex');
const images = new WeakMap<ReturnType<typeof databaseClient>, PhotoCache>();
const states = new WeakMap<
  ReturnType<typeof databaseClient>,
  {
    checkedUntil: number;
    checking?: Promise<void>;
  }
>();
async function privateBucket() {
  if (!hosted()) throw new HttpError(503, 'Supabase Storage belum tersedia.');
  const client = databaseClient();
  let state = states.get(client);
  if (!state) states.set(client, (state = { checkedUntil: 0 }));
  if (state.checkedUntil <= Date.now()) {
    if (!state.checking)
      state.checking = (async () => {
        const { data, error } = await client.storage.getBucket(PHOTO_BUCKET);
        if (error || !data)
          throw new HttpError(503, 'Siapkan bucket foto dengan supabase/photo-storage.sql.');
        if (data.public !== false) throw new HttpError(503, 'Bucket foto harus bersifat privat.');
        state.checkedUntil = Date.now() + 60000;
      })();
    const checking = state.checking;
    try {
      await checking;
    } finally {
      if (state.checking === checking) state.checking = undefined;
    }
  }
  return client.storage.from(PHOTO_BUCKET);
}

type Bucket = Awaited<ReturnType<typeof privateBucket>>;
async function download(bucket: Bucket, path: string) {
  const { data, error } = await bucket.download(path);
  return error || !data ? null : Buffer.from(await data.arrayBuffer());
}
const matchesDigest = (content: Buffer, path: string) =>
  digest(content) === path.slice('profiles/'.length, -'.webp'.length);
function assertDigest(content: Buffer, path: string) {
  if (!matchesDigest(content, path)) throw new HttpError(503, 'Verifikasi foto gagal.');
}
export async function optimizePhoto(photo: string): Promise<Buffer> {
  const match = photo.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match || photo.length > 1100000)
    throw new HttpError(400, 'Gunakan foto JPG, PNG, atau WebP.');
  try {
    const original = Buffer.from(match[2], 'base64');
    const image = sharp(original, { limitInputPixels: 20000000 });
    const metadata = await image.metadata();
    // Preserve existing optimized bytes during migration and backup restoration.
    if (
      metadata.format === 'webp' &&
      metadata.width &&
      metadata.width <= 600 &&
      metadata.height &&
      metadata.height <= 600 &&
      (!metadata.pages || metadata.pages === 1) &&
      (!metadata.orientation || metadata.orientation === 1)
    ) {
      // Metadata alone may parse a truncated file. Decode before preserving bytes.
      await image.clone().raw().toBuffer();
      return original;
    }
    return await image
      .rotate()
      .resize(600, 600, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 78 })
      .toBuffer();
  } catch {
    throw new HttpError(400, 'Foto tidak dapat dibaca. Gunakan gambar yang lebih kecil.');
  }
}

/** Upload immutable objects before committing any reference.
 * Old/unreferenced objects are retained: deleting them could break request history
 * or race with another writer using the same content-addressed photo.
 */
export async function storePhotoBuffer(photo: Buffer): Promise<string> {
  const bucket = await privateBucket();
  const reference = `storage:profiles/${digest(photo)}.webp`;
  const thumbnail = await sharp(photo)
    .resize(160, 160, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 72 })
    .toBuffer();
  await Promise.all(
    [false, true].map(async (small) => {
      const content = small ? thumbnail : photo,
        path = photoPath(reference, small);
      const { error: failed } = await bucket.upload(path, content, {
        contentType: 'image/webp',
        cacheControl: '0',
        upsert: false,
      });
      if (!failed) return;
      // The same photo may already be stored; accept it only if the bytes match.
      const saved = await download(bucket, path);
      if (!saved) throw new HttpError(503, 'Foto tidak dapat disimpan ke Supabase Storage.');
      if (!saved.equals(content))
        throw new HttpError(503, 'Verifikasi foto gagal. Foto lama tetap tersimpan.');
    }),
  );
  return reference;
}

export async function preparePhoto(
  photo: string,
  options: { allowedReference?: string; persist?: boolean } = {},
) {
  if (!photo) return '';
  if (isStoredPhoto(photo)) {
    if (photo !== options.allowedReference)
      throw new HttpError(
        400,
        'Referensi foto tidak valid. Unggah foto atau gunakan salinan JSON lengkap.',
      );
    return photo;
  }
  const optimized = await optimizePhoto(photo);
  return options.persist !== false && hosted()
    ? storePhotoBuffer(optimized)
    : `data:image/webp;base64,${optimized.toString('base64')}`;
}

/** Immutable paths isolate photo changes and credentials. Never caches authorization. */
export async function readStoredPhoto(reference: string, thumbnail = false) {
  const client = databaseClient();
  let cache = images.get(client);
  if (!cache) images.set(client, (cache = new PhotoCache()));
  const path = photoPath(reference, thumbnail);
  return cache.read(path, async () => {
    const shared = await timed('photo_cache', () => readSharedPhoto(path));
    if (shared && (thumbnail || matchesDigest(shared, path))) return shared;
    const bucket = await privateBucket();
    const content = await timed('storage_download', () => download(bucket, path));
    if (!content) throw new HttpError(503, 'Foto tidak tersedia. Coba lagi.');
    if (!thumbnail) assertDigest(content, path);
    saveSharedPhoto(path, content);
    return content;
  });
}

export function canViewPhoto(family: Family, session: Session, reference: string) {
  if (
    family.people.some(
      (person) => person.photo === reference && (session.role === 'admin' || !person.archived),
    )
  )
    return true;
  return !!family.profileRequests?.some(
    (request) =>
      (session.role === 'admin' || isRequestOwner(session, request)) &&
      (request.before.photo === reference || request.changes.photo === reference),
  );
}

export async function exportPhoto(photo: string) {
  if (!isStoredPhoto(photo)) return photo;
  const bucket = await privateBucket(),
    path = photoPath(photo);
  const content = await download(bucket, path);
  if (!content)
    throw new HttpError(503, 'Foto tidak dapat disertakan dalam salinan JSON. Coba lagi.');
  assertDigest(content, path);
  return `data:image/webp;base64,${content.toString('base64')}`;
}

export async function exportPeopleWithPhotos(people: Person[]) {
  const result = structuredClone(people),
    pending = [...new Set(result.map((p) => p.photo).filter(isStoredPhoto))];
  const photos = new Map<string, string>();
  let index = 0;
  await Promise.all(
    Array.from({ length: Math.min(4, pending.length) }, async () => {
      while (index < pending.length) {
        const reference = pending[index++];
        photos.set(reference, await exportPhoto(reference));
      }
    }),
  );
  for (const person of result) person.photo = photos.get(person.photo) || person.photo;
  return result;
}
