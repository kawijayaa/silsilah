import { NextRequest } from 'next/server';
import { withRequestData } from '@/lib/request-data';
import { accountIdentity, deviceSession, setSessionCookie } from '@/lib/auth';
import { body, errorResponse, HttpError, json, originCheck } from '@/lib/http';
import { findAccount } from '@/lib/accounts';
import { createDevice, deviceLabel } from '@/lib/devices';
import { isHousehold } from '@/lib/member-access';
import { auditAccess, findRecoveryCode, recordAccess, useRecoveryCode } from '@/lib/recovery';
import { readFamily, writable } from '@/lib/store';
export const runtime = 'nodejs';
const invalid = () =>
  new HttpError(410, 'Kode ini tidak berlaku. Periksa lagi, atau minta bantuan keluarga.');
/** Public: a printed, single-use code signs in one device. Nothing is used up by `inspect`. */
export const POST = withRequestData(async (req: NextRequest) => {
  try {
    originCheck(req);
    const input = await body(req, 1000);
    if (input.action !== 'inspect' && input.action !== 'accept')
      throw new HttpError(400, 'Tindakan tidak dikenali.');
    if (!writable()) throw new HttpError(403, 'Demo ini hanya dapat dibaca.');
    const code = await findRecoveryCode(input.code);
    if (!code) throw invalid();
    const account = await findAccount(code.account_id);
    if (!account || !account.active || account.role !== 'family') throw invalid();
    const family = await readFamily();
    const { personId, skipIdentity } = accountIdentity(account, family);
    const person = family.people.find((p) => p.id === personId && !p.archived);
    if (input.action === 'inspect') return json({ name: person?.name || account.username });
    await useRecoveryCode(code);
    const { device, token } = await createDevice(
      account.id,
      'invite',
      deviceLabel(req.headers.get('user-agent')),
    );
    await recordAccess(account.id, 'device-recovery', account.username, device.label, device.id);
    await auditAccess(account.username, `Masuk dengan kode pemulihan: akun ${account.username}`);
    const res = json({ ok: true, skipIdentity, household: isHousehold(account.member_ids) });
    setSessionCookie(res, req, deviceSession(account, device, token, family.viewerEpoch, personId));
    return res;
  } catch (e) {
    return errorResponse(e);
  }
});
