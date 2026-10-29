import { NextRequest } from 'next/server';
import { withRequestData } from '@/lib/request-data';
import {
  config,
  environmentPasswordHash,
  getSession,
  setSessionCookie,
  verifyPassword,
} from '@/lib/auth';
import { body, errorResponse, HttpError, json, originCheck } from '@/lib/http';
import { findAccount } from '@/lib/accounts';
import { readFamily } from '@/lib/store';
import { LoginRateLimitError, reserveLoginAttempt } from '@/lib/login-rate-limit';
export const runtime = 'nodejs';
/** Confirms the signed-in user's password again before a sensitive action. */
export const POST = withRequestData(async (req: NextRequest) => {
  try {
    originCheck(req);
    const session = await getSession();
    if (!session) throw new HttpError(401, 'Silakan masuk kembali.');
    const input = await body(req, 1000);
    if (typeof input.password !== 'string' || !input.password || input.password.length > 256)
      throw new HttpError(400, 'Isi kata sandi.');
    const release = await reserveLoginAttempt(req.headers, session.username, config().secret);
    const hash = session.userId
      ? (await findAccount(session.userId))?.password_hash || ''
      : session.role === 'family'
        ? (await readFamily()).viewerPasswordHash || (await environmentPasswordHash('family'))
        : await environmentPasswordHash('admin');
    if (!(await verifyPassword(input.password, hash)))
      throw new HttpError(401, 'Kata sandi belum benar.');
    await release();
    const res = json({ ok: true });
    setSessionCookie(res, req, { ...session, authAt: Date.now() });
    return res;
  } catch (e) {
    const response = errorResponse(e);
    if (e instanceof LoginRateLimitError) response.headers.set('Retry-After', String(e.retryAfter));
    return response;
  }
});
