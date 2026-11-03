import { withRequestData } from '@/lib/request-data';
import { NextRequest } from 'next/server';
import { randomUUID } from 'node:crypto';
import { sessionValid } from '@/lib/auth';
import { authorized, body, errorResponse, HttpError, json, originCheck } from '@/lib/http';
import { mutateFamily } from '@/lib/store';
import { revokeAllDevices } from '@/lib/devices';
/** Ends every family session: password sign-ins and personal devices. */
export const POST = withRequestData(async (req: NextRequest) => {
  try {
    originCheck(req);
    const s = await authorized(true),
      b = await body(req, 2000);
    if (b.action !== 'revoke') throw new HttpError(400, 'Tindakan tidak dikenali.');
    await mutateFamily((f) => {
      if (!sessionValid(s, f)) throw new HttpError(401, 'Silakan masuk kembali.');
      f.viewerEpoch++;
      f.audit.push({
        id: randomUUID(),
        at: new Date().toISOString(),
        actor: s.username,
        action: 'Mengakhiri seluruh sesi keluarga',
        person: '',
      });
      f.audit = f.audit.slice(-1000);
    });
    await revokeAllDevices();
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
});
