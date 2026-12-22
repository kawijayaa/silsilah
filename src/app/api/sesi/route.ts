import { canChooseIdentity } from '@/lib/member-access';
import { withRequestData } from '@/lib/request-data';
import { accountVersion, findAccount, updateAccount } from '@/lib/accounts';
import { NextRequest } from 'next/server';
import {
  accountIdentity,
  COOKIE,
  config,
  decodeSession,
  DEMO_FAMILY,
  demoFamilyAccount,
  equalUsername,
  getSession,
  newSession,
  setSessionCookie,
  verifyPassword,
  passwordHash,
  isBcryptHash,
  environmentPasswordHash,
} from '@/lib/auth';
import { body, errorResponse, HttpError, json, originCheck } from '@/lib/http';
import { mutateFamily, readFamily, writable } from '@/lib/store';
import { revokeDevice } from '@/lib/devices';
import { LoginRateLimitError, reserveLoginAttempt } from '@/lib/login-rate-limit';
export const runtime = 'nodejs';
export const POST = withRequestData(async (req: NextRequest) => {
  try {
    originCheck(req);
    const c = config(),
      b = await body(req, 3000);
    if (
      typeof b.username !== 'string' ||
      !b.username.trim() ||
      b.username.length > 100 ||
      typeof b.password !== 'string' ||
      b.password.length > 256
    )
      throw new HttpError(400, 'Isi nama pengguna dan kata sandi.');
    const releaseAttempt = await reserveLoginAttempt(req.headers, b.username, c.secret);
    const family = await readFamily();
    const normalized = b.username.trim().toLowerCase();
    const isEnvironment = equalUsername(normalized, c.admin);
    let account = isEnvironment ? null : await findAccount(normalized, 'username');
    if (!account && !isEnvironment && c.demo && normalized === DEMO_FAMILY.username)
      account = await demoFamilyAccount();
    const role = isEnvironment ? 'admin' : account?.role || 'family';
    // Unknown users still pay for a hash comparison so timing does not reveal them.
    const candidateHash = isEnvironment
      ? await environmentPasswordHash()
      : account?.active
        ? account.password_hash
        : await environmentPasswordHash();
    const passwordMatches = await verifyPassword(b.password, candidateHash);
    const valid = passwordMatches && (isEnvironment || !!account?.active);
    if (!valid) {
      // Server-only diagnostics: never include credentials, hashes, or user identifiers.
      console.warn('Authentication rejected', {
        role,
        source: isEnvironment ? 'environment' : account ? 'database' : 'unknown',
        reason:
          !isEnvironment && !account
            ? 'username_not_found'
            : account && !account.active
              ? 'account_disabled'
              : 'password_mismatch',
      });
      throw new HttpError(401, 'Nama pengguna atau kata sandi belum benar.');
    }
    if (!isBcryptHash(candidateHash) && Buffer.byteLength(b.password, 'utf8') <= 72) {
      const upgraded = await passwordHash(b.password);
      if (account) account = await updateAccount(account, { password_hash: upgraded });
    }
    await releaseAttempt();
    const identity = account && accountIdentity(account, family);
    const s = {
        ...newSession(role, family.viewerEpoch, !!b.remember),
        remember: !!b.remember,
        ...(account
          ? {
              userId: account.id,
              username: account.username,
              credentialVersion: accountVersion(account),
              personId: identity!.personId,
            }
          : {}),
      },
      res = json({
        role,
        skipIdentity: role === 'family' && !!identity?.skipIdentity,
      });
    setSessionCookie(res, req, s);
    return res;
  } catch (e) {
    if (e instanceof LoginRateLimitError) {
      const response = errorResponse(e);
      response.headers.set('Retry-After', String(e.retryAfter));
      return response;
    }
    return errorResponse(e);
  }
});
export const DELETE = withRequestData(async (req: NextRequest) => {
  try {
    originCheck(req);
    const s = decodeSession(req.cookies.get(COOKIE)?.value);
    if (s?.deviceId) {
      const live = await getSession();
      if (live?.deviceId) await revokeDevice(live.deviceId, live.userId);
    } else if (s && writable())
      await mutateFamily((f) => {
        f.revokedSessions = f.revokedSessions.filter((x) => x.expires > Date.now());
        f.revokedSessions.push({ id: s.id, expires: s.exp });
      });
    const res = json({ ok: true });
    res.cookies.set(COOKIE, '', { httpOnly: true, path: '/', maxAge: 0 });
    return res;
  } catch (e) {
    return errorResponse(e);
  }
});
export const PATCH = withRequestData(async (req: NextRequest) => {
  try {
    originCheck(req);
    const session = await getSession();
    if (!session) throw new HttpError(401, 'Silakan masuk kembali.');
    const input = await body(req, 3000);
    const family = await readFamily();
    if (
      typeof input.personId !== 'string' ||
      !family.people.some((p) => p.id === input.personId && !p.archived)
    )
      throw new HttpError(400, 'Anggota tidak ditemukan.');
    if (!canChooseIdentity(session, input.personId))
      throw new HttpError(403, 'Anda hanya dapat memilih anggota yang ditugaskan.');
    if (session.userId) {
      const account = await findAccount(session.userId);
      if (!account) throw new HttpError(401, 'Silakan masuk kembali.');
      await updateAccount(account, { member_id: input.personId }, false);
    }
    const res = json({ ok: true });
    setSessionCookie(res, req, { ...session, personId: input.personId });
    return res;
  } catch (e) {
    return errorResponse(e);
  }
});
