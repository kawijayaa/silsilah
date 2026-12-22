import { canRequestProfileChange, isLinkedAccount } from '@/lib/member-access';
import { withRequestData } from '@/lib/request-data';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { preparePhoto } from '@/lib/photo-store';
import { authorized, body, errorResponse, HttpError, json, originCheck } from '@/lib/http';
import { readFamily, mutateFamily } from '@/lib/store';
import { addAudit } from '@/lib/audit';
import { isFresh, requireFresh, sessionValid } from '@/lib/auth';
import { memberLinkSchema, personSchema, validateLifeDates } from '@/lib/validation';
import {
  autoApproveRequest,
  isRequestOwner,
  requestedName,
  reviewProfileRequest,
  submitMemberRequest,
  submitProfileRequest,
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
        (isRequestOwner(session, r) && (!!r.link || canRequestProfileChange(session, r.personId))),
    );
    if (req.nextUrl.searchParams.get('summary') === '1')
      return json({ pending: requests.filter((r) => r.status === 'pending').length });
    const id = req.nextUrl.searchParams.get('id');
    if (id && !requests.some((r) => r.id === id))
      throw new HttpError(404, 'Permintaan tidak ditemukan.');
    const compact = req.nextUrl.searchParams.get('compact') === '1';
    const person = req.nextUrl.searchParams.get('person');
    return json({
      ...(session.role === 'admin' ? { autoApprove: !!f.autoApproveRequests } : {}),
      requests: requests
        .filter(
          (r) =>
            (!id || r.id === id) &&
            (!person ||
              r.personId === person ||
              r.link?.of === person ||
              r.link?.coParent === person),
        )
        .map((r) => {
          const personName = f.people.find((p) => p.id === r.personId)?.name || requestedName(r);
          const actingName =
            r.actingPersonId && f.people.find((p) => p.id === r.actingPersonId)?.name;
          const linkName = r.link && f.people.find((p) => p.id === r.link!.of)?.name;
          const coParentName = r.link?.coParent
            ? f.people.find((p) => p.id === r.link!.coParent)?.name
            : undefined;
          if (!compact) return { ...r, personName, actingName, linkName, coParentName };
          const { before: _before, changes, ...metadata } = r;
          return {
            ...metadata,
            personName,
            actingName,
            linkName,
            coParentName,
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
    if (link && session.role !== 'family')
      throw new HttpError(403, 'Hanya anggota keluarga yang dapat mengajukan anggota baru.');
    if (action === 'submit' && !link && !canRequestProfileChange(session, id))
      throw new HttpError(403, 'Anda hanya dapat mengajukan perubahan profil sendiri.');
    const input = action === 'submit' ? personSchema.parse(b.person) : null;
    if (input) {
      validateLifeDates(input);
      const current = link
        ? undefined
        : (await readFamily()).people.find((p) => p.id === id && !p.archived);
      input.photo = await preparePhoto(input.photo, { allowedReference: current?.photo });
    }
    const result = await mutateFamily((f) => {
      if (!sessionValid(session, f))
        throw new HttpError(401, 'Sesi berakhir. Silakan masuk kembali.');
      const submitted =
        action === 'submit' &&
        (link
          ? submitMemberRequest(f, session, input!, link)
          : submitProfileRequest(f, session, id, input!));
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
        } permintaan ${r.link ? 'anggota baru' : 'profil'} ${requestedName(r)}`,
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
