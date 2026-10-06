import { NextRequest } from 'next/server';
import { randomUUID } from 'node:crypto';
import { authorized, errorResponse, HttpError, json, originCheck } from '@/lib/http';
import { readFamily, mutateFamily } from '@/lib/store';
import { withRequestData } from '@/lib/request-data';
import { photoStorageEnabled, preparePhoto } from '@/lib/photo-store';
import { embeddedPhotos, replaceEmbeddedPhotos } from '@/lib/photo-migration';
import { sessionValid } from '@/lib/auth';
export const runtime = 'nodejs';
export const GET = withRequestData(async () => {
  try {
    await authorized(true);
    return json({
      enabled: photoStorageEnabled(),
      remaining: embeddedPhotos(await readFamily()).length,
    });
  } catch (error) {
    return errorResponse(error);
  }
});
export const POST = withRequestData(async (request: NextRequest) => {
  try {
    originCheck(request);
    const session = await authorized(true);
    if (!photoStorageEnabled()) throw new HttpError(400, 'Supabase Storage belum tersedia.');
    const family = await readFamily(),
      batch = embeddedPhotos(family).slice(0, 3);
    if (!batch.length) return json({ remaining: 0, migrated: 0 });
    const replacements = new Map(
      await Promise.all(batch.map(async (photo) => [photo, await preparePhoto(photo)] as const)),
    );
    const result = await mutateFamily((current) => {
      if (!sessionValid(session, current)) throw new HttpError(401, 'Silakan masuk kembali.');
      // Compare exact original values: concurrent edits must never be overwritten.
      const replaced = replaceEmbeddedPhotos(current, replacements);
      if (replaced) {
        current.audit.push({
          id: randomUUID(),
          at: new Date().toISOString(),
          actor: session.username,
          action: 'Memindahkan foto ke Supabase Storage',
          person: '',
        });
        current.audit = current.audit.slice(-1000);
      }
      return { migrated: replaced, remaining: embeddedPhotos(current).length };
    });
    return json(result);
  } catch (error) {
    return errorResponse(error);
  }
});
