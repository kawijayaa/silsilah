import { NextRequest } from 'next/server';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { withRequestData } from '@/lib/request-data';
import {
  accountIdentity,
  deviceSession,
  getSession,
  newSession,
  isFresh,
  seal,
  secureCookie,
  setSessionCookie,
  unseal,
} from '@/lib/auth';
import { body, errorResponse, HttpError, json, originCheck } from '@/lib/http';
import { accountVersion, findAccount } from '@/lib/accounts';
import {
  createDevice,
  deviceLabel,
  findPasskey,
  listPasskeys,
  savePasskey,
  markPasskeyDevice,
  usePasskey,
} from '@/lib/devices';
import { isHousehold } from '@/lib/member-access';
import { recordAccess } from '@/lib/recovery';
import { readFamily, writable } from '@/lib/store';
import { CHALLENGE_COOKIE, CHALLENGE_MS, relyingParty } from '@/lib/passkeys';
export const runtime = 'nodejs';
type Challenge = { challenge: string; userId?: string };
const failed = () => new HttpError(401, 'Sidik jari atau wajah belum dikenali. Coba lagi.');

/**
 * register-options/register: a signed-in personal account adds a passkey (fresh sign-in only).
 * login-options/login: sign in with a passkey, or confirm identity for the current session.
 */
export const POST = withRequestData(async (req: NextRequest) => {
  let verifying = false;
  try {
    originCheck(req);
    const input = await body(req, 20000);
    verifying = input.action === 'login' || input.action === 'register';
    const rp = relyingParty(req);
    const challengeCookie = (purpose: string, value: Challenge, res: ReturnType<typeof json>) => {
      res.cookies.set(CHALLENGE_COOKIE, seal(purpose, value, CHALLENGE_MS), {
        httpOnly: true,
        secure: secureCookie(req),
        sameSite: 'strict',
        path: '/api/kunci-sandi',
        maxAge: CHALLENGE_MS / 1000,
      });
      return res;
    };
    // Each challenge is usable once: the cookie is cleared with every verification.
    const takeChallenge = (purpose: string) =>
      unseal<Challenge>(purpose, req.cookies.get(CHALLENGE_COOKIE)?.value);
    const clear = (res: ReturnType<typeof json>) => {
      res.cookies.set(CHALLENGE_COOKIE, '', {
        httpOnly: true,
        path: '/api/kunci-sandi',
        maxAge: 0,
      });
      return res;
    };

    if (input.action === 'register-options' || input.action === 'register') {
      const session = await getSession();
      if (!session) throw new HttpError(401, 'Silakan masuk kembali.');
      // Passkeys belong to a stored account; shared and environment logins have none.
      if (!session.userId)
        throw new HttpError(403, 'Sidik jari hanya tersedia untuk akun pribadi.');
      if (!writable()) throw new HttpError(403, 'Demo ini hanya dapat dibaca.');
      const account = await findAccount(session.userId);
      if (!account) throw new HttpError(401, 'Silakan masuk kembali.');
      if (account.role === 'family' && isHousehold(account.member_ids))
        throw new HttpError(
          403,
          'Sidik jari tidak tersedia untuk akun yang dipakai bersama di satu ponsel.',
        );
      // A borrowed, already signed-in phone must not be able to add someone else's passkey.
      // Without a password or passkey there is nothing to confirm with, though, so the first
      // passkey may be added later if it is held by this phone and opened by its screen lock.
      const first =
        !isFresh(session) &&
        !!session.deviceId &&
        !account.password_hash &&
        !(await listPasskeys(account.id)).length;
      if (!isFresh(session) && !first)
        throw new HttpError(403, 'Konfirmasi ulang identitas Anda.', 'reauth');
      if (input.action === 'register-options') {
        const existing = await listPasskeys(account.id);
        if (existing.length >= 10) throw new HttpError(400, 'Maksimal 10 sidik jari per akun.');
        const person = (await readFamily()).people.find(
          (p) => p.id === session.personId && !p.archived,
        );
        const options = await generateRegistrationOptions({
          rpName: rp.name,
          rpID: rp.id,
          userName: account.username,
          userDisplayName: person?.name || account.username,
          userID: new TextEncoder().encode(account.id),
          attestationType: 'none',
          excludeCredentials: existing.map((p) => ({
            id: p.id,
            transports: p.transports || undefined,
          })),
          authenticatorSelection: {
            residentKey: 'required',
            userVerification: 'required',
            ...(first ? { authenticatorAttachment: 'platform' as const } : {}),
          },
        });
        return challengeCookie(
          'passkey-register',
          { challenge: options.challenge, userId: account.id },
          json({ options }),
        );
      }
      const expected = takeChallenge('passkey-register');
      if (!expected || expected.userId !== account.id)
        throw new HttpError(400, 'Waktu pendaftaran habis. Coba lagi.');
      const registration = input.response as RegistrationResponseJSON;
      if (first && registration?.authenticatorAttachment !== 'platform')
        throw new HttpError(400, 'Gunakan sidik jari, wajah, atau kunci layar ponsel ini.');
      const verification = await verifyRegistrationResponse({
        response: registration,
        expectedChallenge: expected.challenge,
        expectedOrigin: rp.origin,
        expectedRPID: rp.id,
        requireUserVerification: true,
      }).catch(() => ({ verified: false as const, registrationInfo: undefined }));
      if (!verification.verified || !verification.registrationInfo)
        throw new HttpError(400, 'Sidik jari belum dapat didaftarkan. Coba lagi.');
      const { credential } = verification.registrationInfo;
      if (await findPasskey(credential.id))
        throw new HttpError(409, 'Sidik jari ini sudah terdaftar.');
      await savePasskey({
        id: credential.id,
        account_id: account.id,
        public_key: Buffer.from(credential.publicKey).toString('base64url'),
        counter: credential.counter,
        transports: credential.transports || null,
        label: deviceLabel(req.headers.get('user-agent')),
        created_at: Date.now(),
        last_used_at: null,
      });
      if (session.deviceId) await markPasskeyDevice(session.deviceId);
      await recordAccess(
        account.id,
        'passkey',
        account.username,
        deviceLabel(req.headers.get('user-agent')),
        session.deviceId || null,
      );
      return clear(json({ ok: true }));
    }

    if (input.action === 'login-options') {
      const options = await generateAuthenticationOptions({
        rpID: rp.id,
        userVerification: 'required',
      });
      return challengeCookie('passkey-login', { challenge: options.challenge }, json({ options }));
    }

    if (input.action === 'login') {
      const expected = takeChallenge('passkey-login');
      if (!expected) throw new HttpError(400, 'Waktu masuk habis. Coba lagi.');
      const response = input.response as AuthenticationResponseJSON;
      const passkey = typeof response?.id === 'string' ? await findPasskey(response.id) : null;
      if (!passkey) throw failed();
      const verification = await verifyAuthenticationResponse({
        response,
        expectedChallenge: expected.challenge,
        expectedOrigin: rp.origin,
        expectedRPID: rp.id,
        requireUserVerification: true,
        credential: {
          id: passkey.id,
          publicKey: new Uint8Array(Buffer.from(passkey.public_key, 'base64url')),
          counter: passkey.counter,
          transports: passkey.transports || undefined,
        },
      }).catch(() => null);
      if (!verification?.verified) throw failed();
      if (!(await usePasskey(passkey, verification.authenticationInfo.newCounter))) throw failed();
      const account = await findAccount(passkey.account_id);
      if (!account || !account.active) throw failed();
      const family = await readFamily();
      const current = await getSession();
      // Confirming identity must use the signed-in account's own passkey.
      if (input.confirm === true && current?.userId !== account.id) throw failed();
      const identity = accountIdentity(account, family);
      const res = json({
        ok: true,
        role: account.role,
        skipIdentity: account.role === 'admin' || identity.skipIdentity,
      });
      // Confirming identity for the session already open keeps its device and cookie.
      if (current?.userId === account.id) {
        setSessionCookie(res, req, { ...current, authAt: Date.now() });
        return clear(res);
      }
      // Admins get the same short browser session as a password sign-in, never a device.
      if (account.role === 'admin') {
        setSessionCookie(res, req, {
          ...newSession('admin', family.viewerEpoch, false),
          userId: account.id,
          username: account.username,
          credentialVersion: accountVersion(account),
        });
        return clear(res);
      }
      const { device, token } = await createDevice(
        account.id,
        'passkey',
        deviceLabel(req.headers.get('user-agent')),
        undefined,
        // A passkey held on another phone may be signing in on someone else's computer.
        response.authenticatorAttachment === 'platform' ? 'personal' : 'borrowed',
      );
      await recordAccess(account.id, 'device-passkey', account.username, device.label, device.id);
      setSessionCookie(
        res,
        req,
        deviceSession(account, device, token, family.viewerEpoch, identity.personId),
      );
      return clear(res);
    }
    throw new HttpError(400, 'Tindakan tidak dikenali.');
  } catch (e) {
    const res = errorResponse(e);
    // A failed attempt also consumes the challenge; the client simply asks for a new one.
    if (verifying)
      res.cookies.set(CHALLENGE_COOKIE, '', {
        httpOnly: true,
        path: '/api/kunci-sandi',
        maxAge: 0,
      });
    return res;
  }
});

/** Whether the signed-in account can confirm with a passkey or a password. */
export const GET = withRequestData(async () => {
  try {
    const session = await getSession();
    if (!session) throw new HttpError(401, 'Silakan masuk kembali.');
    const account = session.userId ? await findAccount(session.userId) : null;
    return json({
      passkeys: account ? (await listPasskeys(account.id)).length : 0,
      password: account ? !!account.password_hash : true,
      fresh: isFresh(session),
    });
  } catch (e) {
    return errorResponse(e);
  }
});
