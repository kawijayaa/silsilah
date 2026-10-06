import { storedPhotoResponse } from '../src/lib/photo-response';
import { afterEach, expect, test, vi } from 'vitest';
import sharp from 'sharp';
import { createHash } from 'node:crypto';
import {
  readStoredPhoto,
  preparePhoto,
  signedPhotoUrl,
  exportPhoto,
  exportPeopleWithPhotos,
  canViewPhoto,
} from '../src/lib/photo-store';
import { photoPath, photoSource, isStoredPhoto } from '../src/lib/photo-reference';
import { embeddedPhotos, replaceEmbeddedPhotos } from '../src/lib/photo-migration';
import { seedFamily } from '../src/lib/seed';
import { submitProfileRequest, reviewProfileRequest } from '../src/lib/profile-requests';
import { prepareImport, optimizeImportPhotos } from '../src/lib/import-family';
import type { Session } from '../src/lib/types';

const database = vi.hoisted(() => ({ client: undefined as unknown }));
vi.mock('../src/lib/supabase', () => ({ databaseClient: () => database.client }));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});
function setup() {
  vi.stubEnv('SUPABASE_URL', 'https://storage.invalid');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-only');
  const objects = new Map<string, Buffer>();
  const state = {
    public: false,
    missing: false,
    failUpload: false,
    corrupt: false,
    signs: 0,
    downloads: 0,
  };
  const bucket = {
    upload: vi.fn(async (path: string, data: Buffer) => {
      if (state.failUpload) return { error: { message: 'offline' } };
      if (objects.has(path)) return { error: { statusCode: '409' } };
      objects.set(path, Buffer.from(data));
      return { error: null };
    }),
    download: vi.fn(async (path: string) => {
      state.downloads++;
      const data = objects.get(path);
      return data
        ? {
            data: new Blob([Uint8Array.from(state.corrupt ? Buffer.from('corrupt') : data)]),
            error: null,
          }
        : { data: null, error: { statusCode: '404' } };
    }),
    createSignedUrl: vi.fn(async (path: string, seconds: number) => {
      state.signs++;
      return {
        data: { signedUrl: `https://storage.invalid/${path}?token=${state.signs}&ttl=${seconds}` },
        error: null,
      };
    }),
  };
  database.client = {
    storage: {
      from: (name: string) => {
        expect(name).toBe('family-photos');
        return bucket;
      },
      getBucket: async () => ({
        data: state.missing ? null : { public: state.public },
        error: null,
      }),
    },
  };
  return { objects, state, bucket };
}
async function image(format: 'png' | 'webp' = 'png', width = 1200, height = 600) {
  const data = await sharp({ create: { width, height, channels: 3, background: '#ff0000' } })
    [format]()
    .toBuffer();
  return `data:image/${format};base64,${data.toString('base64')}`;
}
const session = (role: 'family' | 'admin', personId = 'siti', userId = 'account-1'): Session => ({
  role,
  personId,
  userId,
  username: 'keluarga',
  id: 'session-1',
  exp: Date.now() + 100000,
  epoch: 0,
  credentialVersion: 'test',
});

test('hosted uploads verify private profile photos and smaller graph thumbnails', async () => {
  const { objects, state } = setup();
  const ref = await preparePhoto(await image());
  expect(isStoredPhoto(ref)).toBe(true);
  const profile = objects.get(photoPath(ref))!,
    thumbnail = objects.get(photoPath(ref, true))!;
  expect((await sharp(profile).metadata()).width).toBe(600);
  expect((await sharp(thumbnail).metadata()).width).toBe(160);
  expect(thumbnail.length).toBeLessThan(profile.length);
  expect(state.downloads).toBe(2);
  expect(ref).toContain(createHash('sha256').update(profile).digest('hex'));
  expect(await preparePhoto(ref, { allowedReference: ref })).toBe(ref);
  await expect(preparePhoto(ref)).rejects.toThrow('Referensi foto tidak valid');
  expect(photoSource(ref)).toBe(`/api/photos?photo=${encodeURIComponent(ref)}&size=profile`);
  expect(isStoredPhoto('storage:profiles/../../secret')).toBe(false);
  await expect(preparePhoto('https://untrusted.invalid/photo.jpg')).rejects.toThrow('Gunakan foto');
});

test('local and import preview images stay embedded without writing objects', async () => {
  const { bucket } = setup();
  const input = await image();
  expect(await preparePhoto(input, { persist: false })).toMatch(/^data:image\/webp;base64,/);
  vi.stubEnv('SUPABASE_URL', '');
  expect(await preparePhoto(input)).toMatch(/^data:image\/webp;base64,/);
  expect(bucket.upload).not.toHaveBeenCalled();
});

test('missing/public buckets, failed writes and corrupt verification never produce references', async () => {
  const original = await image();
  const missing = setup();
  missing.state.missing = true;
  await expect(preparePhoto(original)).rejects.toThrow('Siapkan bucket');
  const publicBucket = setup();
  publicBucket.state.public = true;
  await expect(preparePhoto(original)).rejects.toThrow('harus bersifat privat');
  expect(publicBucket.bucket.upload).not.toHaveBeenCalled();
  const failure = setup();
  failure.state.failUpload = true;
  await expect(preparePhoto(original)).rejects.toThrow('tidak dapat disimpan');
  const corrupt = setup();
  corrupt.state.corrupt = true;
  await expect(preparePhoto(original)).rejects.toThrow('Verifikasi foto gagal');
});

test('immutable duplicates are verified and retryable after partial upload failure', async () => {
  const { objects } = setup(),
    original = await image();
  const ref = await preparePhoto(original);
  objects.delete(photoPath(ref, true)); // A previous interrupted attempt left only the full photo.
  expect(await preparePhoto(original)).toBe(ref);
  expect(objects.size).toBe(2);
});

test('signed URLs are short lived, reused briefly, then renewed', async () => {
  const { state } = setup(),
    ref = await preparePhoto(await image());
  const now = Date.now();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(now);
  const first = await signedPhotoUrl(ref);
  expect(first).toContain('ttl=120');
  expect(await signedPhotoUrl(ref)).toBe(first);
  expect(state.signs).toBe(1);
  expect(await signedPhotoUrl(ref, true)).toContain('thumbnails/');
  vi.setSystemTime(now + 110000);
  expect(await signedPhotoUrl(ref)).not.toBe(first);
  expect(state.signs).toBe(3);
  state.public = true;
  vi.setSystemTime(now + 180000);
  await expect(signedPhotoUrl(ref)).rejects.toThrow('harus bersifat privat');
});

test('migration preserves optimized image bytes, request history and pending approval', async () => {
  setup();
  const family = seedFamily(0),
    person = family.people.find((p) => p.id === 'siti')!;
  const original = await image('webp', 600, 600),
    proposed = await image('webp', 300, 300);
  person.photo = original;
  const request = submitProfileRequest(family, session('family'), person.id, {
    ...person,
    photo: proposed,
  });
  const pending = embeddedPhotos(family);
  expect(pending).toHaveLength(2);
  const refs = new Map(
    await Promise.all(pending.map(async (photo) => [photo, await preparePhoto(photo)] as const)),
  );
  const version = person.version;
  expect(replaceEmbeddedPhotos(family, refs)).toBe(3);
  expect(person.photo).toBe(refs.get(original));
  expect(person.version).toBe(version);
  expect(embeddedPhotos(family)).toHaveLength(0);
  expect(await exportPhoto(request.before.photo)).toBe(original);
  reviewProfileRequest(family, session('admin'), request.id, 'approve');
  expect(person.photo).toBe(refs.get(proposed));
  expect(await exportPhoto(person.photo)).toBe(proposed);
  expect(replaceEmbeddedPhotos(family, refs)).toBe(0);
});

test('migration does not overwrite a concurrent photo edit or remove stale-request checks', () => {
  const family = seedFamily(0),
    person = family.people.find((p) => p.id === 'siti')!;
  person.photo = 'data:image/webp;base64,old';
  const request = submitProfileRequest(family, session('family'), person.id, {
    ...person,
    occupation: 'New occupation',
  });
  person.photo = 'data:image/webp;base64,new';
  person.version++;
  const version = person.version;
  expect(
    replaceEmbeddedPhotos(family, new Map([['data:image/webp;base64,old', 'storage:old']])),
  ).toBe(1);
  expect(person.photo).toBe('data:image/webp;base64,new');
  expect(person.version).toBe(version);
  expect(request.before.photo).toBe('storage:old');
  expect(() => reviewProfileRequest(family, session('admin'), request.id, 'approve')).toThrow(
    'Profil berubah',
  );
});

test('photo visibility includes current members and only authorized review history', () => {
  const family = seedFamily(0),
    viewer = session('family');
  const member = family.people.find((p) => p.id === viewer.personId)!;
  const current = 'current',
    proposed = 'proposed';
  member.photo = current;
  submitProfileRequest(family, viewer, member.id, { ...member, photo: proposed });
  expect(canViewPhoto(family, viewer, current)).toBe(true);
  expect(canViewPhoto(family, viewer, proposed)).toBe(true);
  expect(canViewPhoto(family, session('family', 'adi', 'other-account'), proposed)).toBe(false);
  expect(canViewPhoto(family, session('family', 'siti', 'other-account'), proposed)).toBe(false);
  expect(canViewPhoto(family, session('admin'), proposed)).toBe(true);
  expect(canViewPhoto(family, viewer, 'unreferenced')).toBe(false);
  member.archived = true;
  member.photo = 'archived-only';
  expect(canViewPhoto(family, viewer, member.photo)).toBe(false);
  expect(canViewPhoto(family, session('admin'), member.photo)).toBe(true);
});

test('portable exports deduplicate downloads and imports regenerate Storage references', async () => {
  const { state } = setup(),
    family = seedFamily(0);
  const ref = await preparePhoto(await image());
  family.people[0].photo = ref;
  family.people[1].photo = ref;
  const before = state.downloads;
  const people = await exportPeopleWithPhotos(family.people);
  expect(state.downloads - before).toBe(1);
  expect(people[0].photo).toMatch(/^data:image\/webp;base64,/);
  expect(family.people[0].photo).toBe(ref);
  const candidate = prepareImport(
    { people, parents: family.parents, partners: family.partners },
    family,
    'replace',
  );
  await optimizeImportPhotos(candidate, new Set(people.map((p) => p.id)));
  expect(await preparePhoto(candidate.people[0].photo)).toBe(ref);
  const downloads = state.downloads;
  await optimizeImportPhotos(candidate, new Set(people.map((p) => p.id)), true);
  expect(candidate.people[0].photo).toBe(ref);
  expect(candidate.people[1].photo).toBe(ref);
  expect(state.downloads - downloads).toBe(2); // Verify one profile/thumbnail pair for both members.
  const pathsOnly = prepareImport({ people: family.people }, family, 'replace');
  await expect(optimizeImportPhotos(pathsOnly, new Set(people.map((p) => p.id)))).rejects.toThrow(
    'Referensi foto tidak valid',
  );
});

test('exports abort rather than silently dropping missing or corrupt photos', async () => {
  const { objects, state } = setup(),
    ref = await preparePhoto(await image());
  state.corrupt = true;
  await expect(exportPhoto(ref)).rejects.toThrow('Verifikasi foto gagal');
  state.corrupt = false;
  objects.clear();
  await expect(exportPhoto(ref)).rejects.toThrow('salinan JSON');
});

test('serves stable private cached photos and revalidates without another Storage download', async () => {
  const { state } = setup();
  const ref = await preparePhoto(await image());
  const before = state.downloads;
  const [a, b] = await Promise.all([readStoredPhoto(ref, true), readStoredPhoto(ref, true)]);
  expect(a.equals(b)).toBe(true);
  expect(state.downloads).toBe(before + 1);
  const response = await storedPhotoResponse(ref, true, new Headers());
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, max-age=60, must-revalidate');
  expect(response.headers.get('vary')).toBe('Cookie');
  expect(Buffer.from(await response.arrayBuffer()).equals(a)).toBe(true);
  const etag = response.headers.get('etag')!;
  const unchanged = await storedPhotoResponse(
    ref,
    true,
    new Headers({ 'if-none-match': `W/${etag}` }),
  );
  expect(unchanged.status).toBe(304);
  expect(state.downloads).toBe(before + 1);
  const profile = await storedPhotoResponse(ref, false, new Headers({ 'if-none-match': etag }));
  expect(profile.status).toBe(200);
  expect(profile.headers.get('etag')).not.toBe(etag);
});
