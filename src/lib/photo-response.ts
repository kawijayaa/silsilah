import { photoPath } from './photo-reference';
import { readStoredPhoto } from './photo-store';
import { timed } from './request-data';

/** Call only AFTER live session and photo visibility checks. */
export async function storedPhotoResponse(photo: string, thumbnail: boolean, request: Headers) {
  const etag = `"${photoPath(photo, thumbnail)}"`;
  const headers = {
    'Content-Type': 'image/webp',
    // Never use a shared CDN cache. A different login cookie must miss browser cache.
    // An address always means the same picture, so a day only delays revoked access.
    'Cache-Control': 'private, max-age=86400, must-revalidate',
    Vary: 'Cookie',
    ETag: etag,
    'X-Content-Type-Options': 'nosniff',
  };
  const matches = (request.get('if-none-match') || '').split(',').map((value) => value.trim());
  if (matches.some((value) => value === etag || value === `W/${etag}` || value === '*'))
    return new Response(null, { status: 304, headers });
  const content = await timed('photo', () => readStoredPhoto(photo, thumbnail));
  return new Response(new Uint8Array(content), { headers });
}
