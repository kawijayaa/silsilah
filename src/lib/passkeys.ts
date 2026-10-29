import type { NextRequest } from 'next/server';
import { HttpError } from './http';

/** The browser binds passkeys to this site. APP_ORIGIN pins it behind proxies. */
export function relyingParty(request: NextRequest) {
  const configured = process.env.APP_ORIGIN?.trim();
  let origin: URL;
  try {
    origin = new URL(
      configured ||
        `${
          request.headers.get('x-forwarded-proto')?.split(',')[0].trim() ||
          request.nextUrl.protocol.replace(':', '')
        }://${request.headers.get('host')}`,
    );
  } catch {
    throw new HttpError(400, 'Alamat situs tidak dikenali.');
  }
  return { id: origin.hostname, origin: origin.origin, name: 'Silsilah' };
}
export const CHALLENGE_COOKIE = 'silsilah_passkey_challenge';
export const CHALLENGE_MS = 5 * 60000;
