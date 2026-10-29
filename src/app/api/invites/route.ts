import { NextRequest } from 'next/server';
import { withRequestData } from '@/lib/request-data';
import { deviceSession, setSessionCookie } from '@/lib/auth';
import { body, errorResponse, HttpError, json, originCheck } from '@/lib/http';
import { findAccount } from '@/lib/accounts';
import { acceptInvite, deviceLabel, findInvite } from '@/lib/devices';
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
    const memberId =
      account.member_ids?.length === 1 ? account.member_ids[0] : account.member_id || '';
    const person = family.people.find((p) => p.id === memberId && !p.archived);
    if (input.action === 'inspect') return json({ name: person?.name || account.username });
    const { device, token } = await acceptInvite(
      invite,
      deviceLabel(req.headers.get('user-agent')),
    );
    const res = json({
      ok: true,
      skipIdentity:
        account.member_ids?.length === 1 &&
        family.people.some((p) => p.id === account.member_ids![0] && !p.archived),
    });
    setSessionCookie(res, req, deviceSession(account, device, token, family.viewerEpoch));
    return res;
  } catch (e) {
    return errorResponse(e);
  }
});
