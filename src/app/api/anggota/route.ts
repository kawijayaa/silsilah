import { withRequestData } from '@/lib/request-data';
import { NextRequest } from 'next/server';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { authorized, body, errorResponse, HttpError, json, originCheck } from '@/lib/http';
import { mutateFamily, readFamily } from '@/lib/store';
import { addAudit } from '@/lib/audit';
import { preparePhoto } from '@/lib/photo-store';
import {
  addPartner,
  assertParentLink,
  linkNewMember,
  memberLinkSchema,
  personSchema,
  validateLifeDates,
  weddingDate,
} from '@/lib/validation';
import { connectMembers } from '@/lib/profile-requests';
import { sessionValid } from '@/lib/auth';
export const runtime = 'nodejs';
export const POST = withRequestData(async (req: NextRequest) => {
  try {
    originCheck(req);
    const session = await authorized(true),
      b = await body(req);
    let input: ReturnType<typeof personSchema.parse> | undefined;
    // Quick add from a profile: create the member and its relationship atomically.
    const quickLink =
      b.action === 'save' && !b.id && b.link ? memberLinkSchema.parse(b.link) : undefined;
    if (b.action === 'save') {
      input = personSchema.parse(b.person);
      validateLifeDates(input);
      const current = (await readFamily()).people.find((p) => p.id === b.id && !p.archived);
      input.photo = await preparePhoto(input.photo, { allowedReference: current?.photo });
    }
    const result = await mutateFamily((f) => {
      if (!sessionValid(session, f))
        throw new HttpError(401, 'Sesi berakhir. Silakan masuk kembali.');
      let personId = String(b.id || ''),
        action = '';
      if (b.action === 'save' && input) {
        if (personId) {
          const p = f.people.find((p) => p.id === personId && !p.archived);
          if (!p) throw new HttpError(404, 'Anggota tidak ditemukan.');
          if (p.version !== input.version)
            throw new HttpError(
              409,
              'Profil telah diubah pengelola lain. Tutup formulir dan muat ulang sebelum mengedit.',
            );
          Object.assign(p, input, { version: p.version + 1 });
          action = `Mengubah profil ${p.name}`;
        } else {
          personId = randomUUID();
          f.people.push({ ...input, id: personId, version: 1, archived: false });
          action = `Menambahkan ${input.name}`;
          if (quickLink) {
            const relatives = linkNewMember(f, personId, quickLink);
            action += ` (${quickLink.as === 'child' ? 'anak' : quickLink.as === 'parent' ? 'orang tua' : 'pasangan'} ${relatives.map((p) => p.name).join(' dan ')})`;
          }
        }
      } else if (b.action === 'archive' || b.action === 'restore') {
        const p = f.people.find((p) => p.id === personId);
        if (!p) throw new HttpError(404, 'Anggota tidak ditemukan.');
        p.archived = b.action === 'archive';
        p.version++;
        action = `${p.archived ? 'Mengarsipkan' : 'Memulihkan'} ${p.name}`;
      } else if (b.action === 'link') {
        const type = z
            .enum(['biological', 'adoptive', 'unspecified', 'guardian', 'partner', 'former'])
            .parse(b.type),
          from = z.string().max(100).parse(b.from),
          to = z.string().max(100).parse(b.to);
        personId = to;
        if (type === 'partner' || type === 'former') {
          addPartner(f, from, to, type === 'former', weddingDate.parse(b.married || ''));
        } else {
          assertParentLink(f, from, to, type);
          f.parents.push({ id: randomUUID(), parent: from, child: to, type });
        }
        action = `Menambah hubungan ${f.people.find((p) => p.id === from)!.name} → ${f.people.find((p) => p.id === to)!.name}`;
      } else if (b.action === 'connect') {
        // The person being added turned out to be recorded already: only join them.
        const link = memberLinkSchema.parse(b.link);
        connectMembers(f, personId, link);
        const name = (id: string) => f.people.find((p) => p.id === id)!.name;
        action = `Menambah hubungan ${name(link.of)} → ${name(personId)}`;
      } else if (b.action === 'married') {
        const partner = f.partners.find((e) => e.id === b.linkId);
        if (!partner) throw new HttpError(404, 'Hubungan tidak ditemukan.');
        const married = weddingDate.parse(b.married || '');
        if (married) partner.married = married;
        else delete partner.married;
        const name = (id: string) => f.people.find((p) => p.id === id)?.name || '—';
        personId = partner.b;
        action = `Mengubah tanggal menikah ${name(partner.a)} dan ${name(partner.b)}`;
      } else if (b.action === 'unlink') {
        const id = String(b.linkId || '');
        const parent = f.parents.find((e) => e.id === id),
          partner = f.partners.find((e) => e.id === id);
        if (!parent && !partner) throw new HttpError(404, 'Hubungan tidak ditemukan.');
        const [from, to] = parent ? [parent.parent, parent.child] : [partner!.a, partner!.b];
        const name = (id: string) => f.people.find((p) => p.id === id)?.name || '—';
        f.parents = f.parents.filter((e) => e.id !== id);
        f.partners = f.partners.filter((e) => e.id !== id);
        personId = to;
        action = `Menghapus hubungan ${name(from)} → ${name(to)}`;
      } else throw new HttpError(400, 'Tindakan tidak dikenali.');
      addAudit(f, session.username, action, personId);
      return { id: personId };
    });
    return json(result);
  } catch (e) {
    return errorResponse(e);
  }
});
