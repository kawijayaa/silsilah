import { canChooseIdentity } from '@/lib/member-access';
import { withRequestData } from '@/lib/request-data';
import { accountVersion, findAccount, updateAccount } from '@/lib/accounts';
import { NextRequest } from 'next/server';
import {
  COOKIE,
  config,
  decodeSession,
  equalUsername,
  getSession,
  newSession,
  signSession,
  verifyPassword,
  passwordHash,
  isBcryptHash,
  environmentPasswordHash,
} from '@/lib/auth';
import { body, errorResponse, HttpError, json, originCheck } from '@/lib/http';
import { mutateFamily, readFamily, writable } from '@/lib/store';
export const runtime = 'nodejs';
const failures = new Map<string, { count: number; until: number }>();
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
    // Per-process throttling bounds repeated failed login attempts.
    const key = req.headers.get('x-forwarded-for')?.split(',')[0] || 'local',
      now = Date.now();
    const hit = failures.get(key);
    if (hit && hit.until > now && hit.count >= 10)
      throw new HttpError(429, 'Terlalu banyak percobaan. Coba lagi dalam beberapa menit.');
    const family = await readFamily();
    const normalized = b.username.trim().toLowerCase();
    const explicitRole = b.role === 'admin' || b.role === 'family' ? b.role : null;
    const matchesAdmin = equalUsername(normalized, c.admin);
    const matchesFamily = !!c.viewer && equalUsername(normalized, c.viewer);
    let account = matchesAdmin || matchesFamily ? null : await findAccount(normalized, 'username');
    const role =
      explicitRole ||
      (matchesAdmin ? 'admin' : matchesFamily ? 'family' : account?.role || 'family');
    const isEnvironment = role === 'admin' ? matchesAdmin : matchesFamily;
    const candidateHash = isEnvironment
      ? role === 'family' && family.viewerPasswordHash
        ? family.viewerPasswordHash
        : await environmentPasswordHash(role)
      : account?.active && account.role === role
        ? account.password_hash
        : await environmentPasswordHash('admin');
    const passwordMatches = await verifyPassword(b.password, candidateHash);
    const valid =
      passwordMatches && (isEnvironment || (!!account && account.active && account.role === role));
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
              : account && account.role !== role
                ? 'role_mismatch'
                : 'password_mismatch',
      });
      failures.set(key, {
        count: hit && hit.until > now ? hit.count + 1 : 1,
        until: now + 5 * 60000,
      });
      if (failures.size > 5000)
        for (const [k, v] of failures) if (v.until < now) failures.delete(k);
      throw new HttpError(401, 'Nama pengguna atau kata sandi belum benar.');
    }
    if (!isBcryptHash(candidateHash) && Buffer.byteLength(b.password, 'utf8') <= 72) {
      const upgraded = await passwordHash(b.password);
      if (account) account = await updateAccount(account, { password_hash: upgraded });
      else if (role === 'family' && writable())
        await mutateFamily((f) => {
          if (f.viewerPasswordHash !== candidateHash)
            throw new HttpError(409, 'Kata sandi berubah. Silakan masuk kembali.');
          f.viewerPasswordHash = upgraded;
        });
    }
    failures.delete(key);
    const s = {
        ...newSession(role, family.viewerEpoch, !!b.remember),
        remember: !!b.remember,
        ...(account
          ? {
              userId: account.id,
              username: account.username,
              credentialVersion: accountVersion(account),
              personId:
                account.member_ids?.length === 1
                  ? account.member_ids[0]
                  : account.member_id || undefined,
            }
          : {}),
      },
      res = json({
        role,
        skipIdentity:
          role === 'family' &&
          account?.member_ids?.length === 1 &&
          family.people.some((person) => person.id === account!.member_ids![0] && !person.archived),
      });
    res.cookies.set(COOKIE, signSession(s), {
      httpOnly: true,
      secure: req.nextUrl.protocol === 'https:',
      sameSite: 'lax',
      path: '/',
      ...(b.remember ? { maxAge: 30 * 86400 } : {}),
    });
    return res;
  } catch (e) {
    return errorResponse(e);
  }
});
export const DELETE = withRequestData(async (req: NextRequest) => {
  try {
    originCheck(req);
    const s = decodeSession(req.cookies.get(COOKIE)?.value);
    if (s && writable())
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
export const GET = withRequestData(async () => {
  try {
    const s = await getSession();
    return s
      ? json({ role: s.role, username: s.username })
      : json({ error: 'Silakan masuk.' }, 401);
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
    res.cookies.set(COOKIE, signSession({ ...session, personId: input.personId }), {
      httpOnly: true,
      secure: req.nextUrl.protocol === 'https:',
      sameSite: 'lax',
      path: '/',
      ...(session.remember
        ? { maxAge: Math.max(1, Math.floor((session.exp - Date.now()) / 1000)) }
        : {}),
    });
    return res;
  } catch (e) {
    return errorResponse(e);
  }
});
