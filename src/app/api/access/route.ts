import { withRequestData } from '@/lib/request-data';
import { NextRequest } from 'next/server';
import { randomUUID } from 'node:crypto';
import { passwordHash, sessionValid } from '@/lib/auth';
import { authorized, body, errorResponse, HttpError, json, originCheck } from '@/lib/http';
import { mutateFamily } from '@/lib/store';
export const POST = withRequestData(async (req: NextRequest) => {
  try {
    originCheck(req);
    const s = await authorized(true),
      b = await body(req, 2000);
    if (b.action !== 'revoke' && b.action !== 'rotate')
      throw new HttpError(400, 'Tindakan tidak dikenali.');
    if (
      b.action === 'rotate' &&
      (typeof b.password !== 'string' || b.password.length < 10 || b.password.length > 128)
    )
      throw new HttpError(400, 'Gunakan kata sandi sepanjang 10–128 karakter.');
    const hash = b.action === 'rotate' ? await passwordHash(b.password) : null;
    await mutateFamily((f) => {
      if (!sessionValid(s, f)) throw new HttpError(401, 'Silakan masuk kembali.');
      f.viewerEpoch++;
      if (hash) f.viewerPasswordHash = hash;
      f.audit.push({
        id: randomUUID(),
        at: new Date().toISOString(),
        actor: s.username,
        action: hash ? 'Mengganti kata sandi keluarga' : 'Mengakhiri seluruh sesi keluarga',
        person: '',
      });
    });
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
});
