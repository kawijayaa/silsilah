import { NextRequest } from 'next/server';
import { withRequestData } from '@/lib/request-data';
import { config, getSession, setSessionCookie } from '@/lib/auth';
import { errorResponse, HttpError, json, originCheck } from '@/lib/http';
import { findDevice, rotateDevice, ROTATE_MS } from '@/lib/devices';
export const runtime = 'nodejs';
/** Called by the app on load: rotates a device's token so a copied cookie stops working. */
export const POST = withRequestData(async (req: NextRequest) => {
  try {
    originCheck(req);
    const session = await getSession();
    if (!session) throw new HttpError(401, 'Silakan masuk kembali.');
    if (!session.deviceId) return json({ ok: true });
    const device = await findDevice(session.deviceId);
    if (!device) throw new HttpError(401, 'Silakan masuk kembali.');
    // A pending token means the last response was lost or is still in flight: reissue.
    if (!device.pending_hash && Date.now() - device.rotated_at < ROTATE_MS)
      return json({ ok: true });
    const token = await rotateDevice(device, config().secret);
    const res = json({ ok: true });
    if (token)
      setSessionCookie(res, req, { ...session, deviceToken: token, exp: device.expires_at });
    return res;
  } catch (e) {
    return errorResponse(e);
  }
});
