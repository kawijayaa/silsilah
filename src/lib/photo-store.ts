import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { databaseClient } from './supabase';
import { HttpError } from './http';
import { isStoredPhoto, photoPath } from './photo-reference';
import type { Family, Person, Session } from './types';
import { PhotoCache } from './photo-cache';
import { timed } from './request-data';

export const PHOTO_BUCKET = 'family-photos';
export const PHOTO_URL_SECONDS = 120;
export const photoStorageEnabled = () =>
  !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
const digest = (data: Buffer) => createHash('sha256').update(data).digest('hex');
const images = new WeakMap<ReturnType<typeof databaseClient>, PhotoCache>();
const states = new WeakMap<
  ReturnType<typeof databaseClient>,
  {
    checkedUntil: number;
    checking?: Promise<void>;
    signed: Map<string, { url: string; expires: number }>;
  }
>();
async function privateBucket() {
  if (!photoStorageEnabled()) throw new HttpError(503, 'Supabase Storage belum tersedia.');
  const client = databaseClient();
  let state = states.get(client);
  if (!state) states.set(client, (state = { checkedUntil: 0, signed: new Map() }));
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
  return { bucket: client.storage.from(PHOTO_BUCKET), state };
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

/** Upload immutable objects and read both back before committing any reference.
 * Old/unreferenced objects are retained: deleting them could break request history
 * or race with another writer using the same content-addressed photo.
 */
export async function storePhotoBuffer(photo: Buffer): Promise<string> {
  const { bucket } = await privateBucket();
  const reference = `storage:profiles/${digest(photo)}.webp`;
  const thumbnail = await sharp(photo)
    .resize(160, 160, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 72 })
    .toBuffer();
  await Promise.all(
    [false, true].map(async (small) => {
      const content = small ? thumbnail : photo,
        path = photoPath(reference, small);
      // A duplicate immutable path is safe only when the existing bytes verify.
      await bucket.upload(path, content, {
        contentType: 'image/webp',
        cacheControl: '0',
        upsert: false,
      });
      const { data, error } = await bucket.download(path);
      if (error || !data)
        throw new HttpError(503, 'Foto tidak dapat disimpan ke Supabase Storage.');
      const saved = Buffer.from(await data.arrayBuffer());
      if (!saved.equals(content))
        throw new HttpError(503, 'Verifikasi foto gagal. Foto lama tetap tersimpan.');
      // If an upload failed for another reason but a matching object already exists,
      // verification still proves the reference can safely be committed.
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
  return options.persist !== false && photoStorageEnabled()
    ? storePhotoBuffer(optimized)
    : `data:image/webp;base64,${optimized.toString('base64')}`;
}

/** Authorize before calling. URLs expire even when held in a server-instance cache. */
export async function signedPhotoUrl(reference: string, thumbnail = false) {
  const { bucket, state } = await privateBucket();
  const path = photoPath(reference, thumbnail),
    now = Date.now();
  const cached = state.signed.get(path);
  if (cached && cached.expires > now + 15000) return cached.url;
  const { data, error } = await bucket.createSignedUrl(path, PHOTO_URL_SECONDS);
  if (error || !data) throw new HttpError(503, 'Foto tidak tersedia. Coba lagi.');
  state.signed.delete(path);
  state.signed.set(path, { url: data.signedUrl, expires: now + PHOTO_URL_SECONDS * 1000 });
  if (state.signed.size > 512) state.signed.delete(state.signed.keys().next().value!);
  return data.signedUrl;
}

/** Immutable paths isolate photo changes and credentials. Never caches authorization. */
export async function readStoredPhoto(reference: string, thumbnail = false) {
  const client = databaseClient();
  let cache = images.get(client);
  if (!cache) images.set(client, (cache = new PhotoCache()));
  const path = photoPath(reference, thumbnail);
  return cache.read(path, async () => {
    const { bucket } = await privateBucket();
    const { data, error } = await timed('storage_download', () => bucket.download(path));
    if (error || !data) throw new HttpError(503, 'Foto tidak tersedia. Coba lagi.');
    const content = Buffer.from(await data.arrayBuffer());
    if (!thumbnail && digest(content) !== path.slice('profiles/'.length, -'.webp'.length))
      throw new HttpError(503, 'Verifikasi foto gagal.');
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
      (session.role === 'admin' ||
        (request.personId === session.personId &&
          (request.userId
            ? request.userId === session.userId
            : request.username === session.username))) &&
      (request.before.photo === reference || request.changes.photo === reference),
  );
}

export async function exportPhoto(photo: string) {
  if (!isStoredPhoto(photo)) return photo;
  const { bucket } = await privateBucket();
  const { data, error } = await bucket.download(photoPath(photo));
  if (error || !data)
    throw new HttpError(503, 'Foto tidak dapat disertakan dalam salinan JSON. Coba lagi.');
  const content = Buffer.from(await data.arrayBuffer());
  if (digest(content) !== photoPath(photo).slice('profiles/'.length, -'.webp'.length))
    throw new HttpError(503, 'Verifikasi foto gagal.');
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
