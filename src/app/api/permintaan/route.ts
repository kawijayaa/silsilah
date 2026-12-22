import { canRequestProfileChange, isLinkedAccount } from '@/lib/member-access';
import { withRequestData } from '@/lib/request-data';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { preparePhoto } from '@/lib/photo-store';
import { authorized, body, errorResponse, HttpError, json, originCheck } from '@/lib/http';
import { readFamily, mutateFamily } from '@/lib/store';
import { addAudit } from '@/lib/audit';
import { isFresh, requireFresh, sessionValid } from '@/lib/auth';
import { keepUntouchedNames } from '@/lib/person-names';
import { memberLinkSchema, personSchema, validateLifeDates } from '@/lib/validation';
import {
  autoApproveRequest,
  editRequest,
  isRequestOwner,
  requestedName,
  reviewProfileRequest,
  submitConnectRequest,
  submitMemberRequest,
  submitProfileRequest,
  waitingFor,
} from '@/lib/profile-requests';
export const runtime = 'nodejs';
const auditVerbs = { submit: 'Mengajukan', approve: 'Menyetujui', reject: 'Menolak' } as const;
export const GET = withRequestData(async (req: NextRequest) => {
  try {
    const session = await authorized();
    const f = await readFamily();
    const requests = (f.profileRequests || []).filter(
      (r) =>
        session.role === 'admin' ||
        (isRequestOwner(session, r) &&
          (!!r.link ||
            !!r.connect ||
            !!r.suggestion ||
            canRequestProfileChange(session, r.personId))),
    );
    if (req.nextUrl.searchParams.get('jumlah') === '1')
      return json({ pending: requests.filter((r) => r.status === 'pending').length });
    const id = req.nextUrl.searchParams.get('id');
    if (id && !requests.some((r) => r.id === id))
      throw new HttpError(404, 'Permintaan tidak ditemukan.');
    const compact = req.nextUrl.searchParams.get('ringkas') === '1';
    const person = req.nextUrl.searchParams.get('anggota');
    return json({
      ...(session.role === 'admin' ? { autoApprove: !!f.autoApproveRequests } : {}),
      requests: requests
        .filter(
          (r) =>
            (!id || r.id === id) &&
            (!person ||
              r.personId === person ||
              [r.link, r.connect].some((l) => l?.of === person || l?.coParent === person)),
        )
        .map((r) => {
          const personName = f.people.find((p) => p.id === r.personId)?.name || requestedName(r);
          const actingName =
            r.actingPersonId && f.people.find((p) => p.id === r.actingPersonId)?.name;
          const named = r.link || r.connect;
          // A relative who is still waiting for review is named by their own request.
          const nameOf = (id?: string) => {
            if (!id) return undefined;
            const other = f.profileRequests?.find((q) => q.link && q.personId === id);
            return (
              f.people.find((p) => p.id === id)?.name || (other ? requestedName(other) : undefined)
            );
          };
          const linkName = nameOf(named?.of);
          const coParentName = nameOf(named?.coParent);
          const partnerName = nameOf(named?.partner);
          const waiting = waitingFor(f, r).map((q) => ({ id: q.id, name: requestedName(q) }));
          const names = { personName, actingName, linkName, coParentName, partnerName, waiting };
          if (!compact) {
            // The sender may not be allowed to see the whole profile, only what they asked for.
            const before =
              session.role === 'admin'
                ? r.before
                : Object.fromEntries(Object.entries(r.before).filter(([key]) => key in r.changes));
            return {
              ...r,
              before,
              ...names,
              ...(session.role === 'admin' && !r.link
                ? { current: f.people.find((p) => p.id === r.personId && !p.archived) }
                : {}),
            };
          }
          const { before: _before, changes, ...metadata } = r;
          return {
            ...metadata,
            ...names,
            changedFields: Object.keys(changes),
          };
        })
        .reverse(),
    });
  } catch (e) {
    return errorResponse(e);
  }
});
export const POST = withRequestData(async (req: NextRequest) => {
  try {
    originCheck(req);
    const session = await authorized();
    const b = await body(req);
    const action = z.enum(['submit', 'approve', 'reject', 'settings']).parse(b.action);
    if (action !== 'submit' && session.role !== 'admin')
      throw new HttpError(403, 'Hanya pengelola yang dapat meninjau permintaan.');
    if (action === 'settings') {
      requireFresh(session);
      const autoApprove = z.boolean().parse(b.autoApprove);
      await mutateFamily((f) => {
        if (!sessionValid(session, f))
          throw new HttpError(401, 'Sesi berakhir. Silakan masuk kembali.');
        f.autoApproveRequests = autoApprove;
        addAudit(
          f,
          session.username,
          `${autoApprove ? 'Menyalakan' : 'Mematikan'} persetujuan otomatis permintaan`,
        );
      });
      return json({ autoApprove });
    }
    if (action === 'submit' && session.role === 'family' && !isLinkedAccount(session))
      throw new HttpError(
        403,
        'Minta pengelola menautkan akun ini ke profil Anda terlebih dahulu.',
      );
    // Submitting without an id proposes a new member joined to an existing one.
    const link = action === 'submit' && !b.id ? memberLinkSchema.parse(b.link) : undefined;
    const id = link ? '' : z.string().min(1).max(100).parse(b.id);
    // An id with a link, and no profile, asks to join two members who both exist.
    const connect =
      action === 'submit' && !link && b.link && !b.person
        ? memberLinkSchema.parse(b.link)
        : undefined;
    const note =
      action === 'submit'
        ? z
            .string()
            .trim()
            .max(500)
            .default('')
            .parse(b.note ?? '')
        : '';
    if (link && session.role !== 'family')
      throw new HttpError(403, 'Hanya anggota keluarga yang dapat mengajukan anggota baru.');
    if (action === 'submit' && session.role !== 'family')
      throw new HttpError(403, 'Pengelola dapat mengubah profil secara langsung.');
    // A reviewer may correct the values before approving them.
    const input =
      (action === 'submit' && !connect) || (action === 'approve' && b.person)
        ? personSchema.parse(b.person)
        : null;
    if (input) {
      validateLifeDates(input);
      const family = await readFamily();
      const request =
        action === 'approve' ? family.profileRequests?.find((r) => r.id === id) : undefined;
      const current = family.people.find((p) => p.id === (request?.personId || id) && !p.archived);
      if (action === 'submit' && current) keepUntouchedNames(input, b.person, current);
      input.photo = await preparePhoto(input.photo, {
        allowedReference:
          request && input.photo === request.changes.photo ? input.photo : current?.photo,
      });
    }
    const result = await mutateFamily((f) => {
      if (!sessionValid(session, f))
        throw new HttpError(401, 'Sesi berakhir. Silakan masuk kembali.');
      const submitted =
        action === 'submit' &&
        (link
          ? submitMemberRequest(f, session, input!, link, note)
          : connect
            ? submitConnectRequest(f, session, id, connect, note)
            : submitProfileRequest(f, session, id, input!, note));
      if (action === 'approve' && input) {
        const request = f.profileRequests?.find((r) => r.id === id);
        if (!request) throw new HttpError(404, 'Permintaan tidak ditemukan.');
        editRequest(f, request, input);
      }
      // Anyone signed in may propose, because an admin reviews it. Skipping that review
      // needs a recent identity check, so a borrowed phone cannot change the tree.
      const r = submitted
        ? isFresh(session)
          ? autoApproveRequest(f, submitted)
          : submitted
        : reviewProfileRequest(
            f,
            session,
            id,
            action as 'approve' | 'reject',
            typeof b.reason === 'string' ? b.reason : '',
          );
      addAudit(
        f,
        session.username,
        `${
          r.autoApproved ? 'Mengajukan dan otomatis menyetujui' : auditVerbs[action]
        } permintaan ${r.link ? 'anggota baru' : r.connect ? 'hubungan' : 'profil'} ${requestedName(r)}`,
        r.personId,
      );
      // A proposed member has no profile until approved, so point back at the existing one.
      // An approved new member exists now, so it can be opened directly.
      return {
        id: link && r.status !== 'approved' ? link.of : r.personId,
        requestId: r.id,
        status: r.status,
      };
    });
    return json(result);
  } catch (e) {
    return errorResponse(e);
  }
});
