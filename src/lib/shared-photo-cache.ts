import { getCache, waitUntil } from '@vercel/functions';
/**
 * Photo bytes shared by every server instance on Vercel, so a restart does not mean downloading
 * them from Supabase Storage again. Paths name their content, so an entry never becomes outdated.
 * Authentication must happen before reading. Any trouble here simply means a normal download.
 */
const TTL_SECONDS = 30 * 24 * 60 * 60;
/** Entries are limited to 2 MB, and base64 adds a third. */
const MAX_BYTES = 1024 * 1024;
const WAIT_MS = 500;
const enabled = () => process.env.VERCEL === '1';
const cache = () => getCache({ namespace: 'photos' });
export async function readSharedPhoto(path: string): Promise<Buffer | null> {
  if (!enabled()) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const value = await Promise.race([
      cache().get(path),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), WAIT_MS);
      }),
    ]);
    return typeof value === 'string' && value ? Buffer.from(value, 'base64') : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
/** Saved after the photo is on its way, so nobody waits for it. */
export function saveSharedPhoto(path: string, content: Buffer) {
  if (!enabled() || content.length > MAX_BYTES) return;
  try {
    waitUntil(
      cache()
        .set(path, content.toString('base64'), { ttl: TTL_SECONDS })
        .catch(() => {}),
    );
  } catch {
    // The photo was already read; keeping a copy is only an optimisation.
  }
}
