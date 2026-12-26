import { NextRequest } from 'next/server';
import { withRequestData } from '@/lib/request-data';
import { accountIdentity, deviceSession, setSessionCookie } from '@/lib/auth';
import { body, errorResponse, HttpError, json, originCheck } from '@/lib/http';
import { findAccount } from '@/lib/accounts';
import { acceptInvite, deviceLabel, findInvite, invitedByHelper } from '@/lib/devices';
import { isHousehold } from '@/lib/member-access';
import { recordAccess } from '@/lib/recovery';
import { readFamily } from '@/lib/store';
export const runtime = 'nodejs';
const invalid = () =>
  new HttpError(410, 'Undangan ini tidak berlaku lagi. Minta pengelola membuat undangan baru.');
/**
 * Public: the link itself is the credential. `inspect` only reveals who it is for;
 * nothing is consumed until the person taps the button, so link previews are harmless.
 */
export const POST = withRequestData(async (req: NextRequest) => {
  try {
    originCheck(req);
    const input = await body(req, 1000);
    if (input.action !== 'inspect' && input.action !== 'accept')
      throw new HttpError(400, 'Tindakan tidak dikenali.');
    const invite = await findInvite(input.token);
    if (!invite) throw invalid();
    const account = await findAccount(invite.account_id);
    if (!account || !account.active || account.role !== 'family') throw invalid();
    const family = await readFamily();
    const { personId, skipIdentity } = accountIdentity(account, family);
    const person = family.people.find((p) => p.id === personId && !p.archived);
    if (input.action === 'inspect') return json({ name: person?.name || account.username });
    const { device, token } = await acceptInvite(
      invite,
      deviceLabel(req.headers.get('user-agent')),
    );
    const helper = invitedByHelper(invite.created_by);
    await recordAccess(
      account.id,
      helper ? 'device-helper' : 'device-invite',
      helper || invite.created_by,
      device.label,
      device.id,
    );
    // Whoever unlocks a shared phone could use its passkey, so households are not offered one.
    const res = json({ ok: true, skipIdentity, household: isHousehold(account.member_ids) });
    setSessionCookie(res, req, deviceSession(account, device, token, family.viewerEpoch, personId));
    return res;
  } catch (e) {
    return errorResponse(e);
  }
});
