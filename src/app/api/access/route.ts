import { withRequestData } from '@/lib/request-data';
import { NextRequest } from 'next/server';
import { randomUUID } from 'node:crypto';
import { passwordHash, sessionValid } from '@/lib/auth';
import { authorized, body, errorResponse, HttpError, json, originCheck } from '@/lib/http';
import { mutateFamily } from '@/lib/store';
import { revokeAllDevices } from '@/lib/devices';
export const POST = withRequestData(async (req: NextRequest) => {
  try {
    originCheck(req);
    const s = await authorized(true),
      b = await body(req, 2000);
    if (b.action !== 'revoke' && b.action !== 'rotate' && b.action !== 'shared-login')
      throw new HttpError(400, 'Tindakan tidak dikenali.');
    if (b.action === 'shared-login' && typeof b.enabled !== 'boolean')
      throw new HttpError(400, 'Tindakan tidak dikenali.');
    if (
      b.action === 'rotate' &&
      (typeof b.password !== 'string' || b.password.length < 10 || b.password.length > 128)
    )
      throw new HttpError(400, 'Gunakan kata sandi sepanjang 10–128 karakter.');
    const hash = b.action === 'rotate' ? await passwordHash(b.password) : null;
    await mutateFamily((f) => {
      if (!sessionValid(s, f)) throw new HttpError(401, 'Silakan masuk kembali.');
      if (b.action === 'shared-login') f.sharedLoginDisabled = !b.enabled;
      else f.viewerEpoch++;
      if (hash) f.viewerPasswordHash = hash;
      f.audit.push({
        id: randomUUID(),
        at: new Date().toISOString(),
        actor: s.username,
        action:
          b.action === 'shared-login'
            ? b.enabled
              ? 'Mengaktifkan login keluarga bersama'
              : 'Menonaktifkan login keluarga bersama'
            : hash
              ? 'Mengganti kata sandi keluarga'
              : 'Mengakhiri seluruh sesi keluarga',
        person: '',
      });
      f.audit = f.audit.slice(-1000);
    });
    // Ending every family session includes personal devices; a password change does not.
    if (b.action === 'revoke') await revokeAllDevices();
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
});
