import { withRequestData } from '@/lib/request-data';
import { NextRequest } from 'next/server';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { authorized, body, errorResponse, HttpError, json, originCheck } from '@/lib/http';
import { mutateFamily, readFamily } from '@/lib/store';
import { preparePhoto } from '@/lib/photo-store';
import {
  assertParentLink,
  personSchema,
  validateLifeDates,
  validateEducation,
} from '@/lib/validation';
import { validateBranchAssignments } from '@/lib/branches';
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
      b.action === 'save' && !b.id && b.link
        ? z
            .object({
              as: z.enum(['child', 'parent', 'partner']),
              of: z.string().min(1).max(100),
              type: z.enum(['biological', 'adoptive', 'unspecified']).default('biological'),
            })
            .parse(b.link)
        : undefined;
    if (b.action === 'save') {
      input = personSchema.parse(b.person);
      validateLifeDates(input);
      validateEducation(input.education);
      const current = (await readFamily()).people.find((p) => p.id === b.id && !p.archived);
      input.photo = await preparePhoto(input.photo, { allowedReference: current?.photo });
    }
    const result = await mutateFamily((f) => {
      if (!sessionValid(session, f))
        throw new HttpError(401, 'Sesi berakhir. Silakan masuk kembali.');
      let personId = String(b.id || ''),
        action = '';
      if (b.action === 'save' && input) {
        validateBranchAssignments(f, input.branchIds);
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
            const other = f.people.find((p) => p.id === quickLink.of && !p.archived);
            if (!other) throw new HttpError(400, 'Anggota tidak ditemukan.');
            if (quickLink.as === 'partner')
              f.partners.push({ id: randomUUID(), a: other.id, b: personId, former: false });
            else {
              const [parent, child] =
                quickLink.as === 'child' ? [other.id, personId] : [personId, other.id];
              assertParentLink(f, parent, child, quickLink.type);
              f.parents.push({ id: randomUUID(), parent, child, type: quickLink.type });
            }
            action += ` (${quickLink.as === 'child' ? 'anak' : quickLink.as === 'parent' ? 'orang tua' : 'pasangan'} ${other.name})`;
          }
        }
      } else if (b.action === 'archive' || b.action === 'restore') {
        const p = f.people.find((p) => p.id === personId);
        if (!p) throw new HttpError(404, 'Anggota tidak ditemukan.');
        if (b.action === 'restore') {
          for (const e of f.parents.filter((e) => e.parent === personId || e.child === personId)) {
            const other = f.people.find(
              (x) => x.id === (e.parent === personId ? e.child : e.parent),
            );
            if (other && !other.archived) {
              const copy = {
                ...f,
                people: f.people.map((x) => (x.id === personId ? { ...x, archived: false } : x)),
                parents: f.parents.filter((x) => x.id !== e.id),
              };
              assertParentLink(copy, e.parent, e.child, e.type);
            }
          }
        }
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
          if (from === to) throw new HttpError(400, 'Pilih dua anggota berbeda.');
          if (![from, to].every((id) => f.people.some((p) => p.id === id && !p.archived)))
            throw new HttpError(400, 'Anggota tidak ditemukan.');
          if (f.partners.some((e) => [e.a, e.b].includes(from) && [e.a, e.b].includes(to)))
            throw new HttpError(409, 'Hubungan pasangan sudah ada.');
          f.partners.push({ id: randomUUID(), a: from, b: to, former: type === 'former' });
        } else {
          assertParentLink(f, from, to, type);
          f.parents.push({ id: randomUUID(), parent: from, child: to, type });
        }
        action = `Menambah hubungan ${f.people.find((p) => p.id === from)!.name} → ${f.people.find((p) => p.id === to)!.name}`;
      } else if (b.action === 'unlink') {
        const id = String(b.linkId || '');
        const found = f.parents.find((e) => e.id === id) || f.partners.find((e) => e.id === id);
        if (!found) throw new HttpError(404, 'Hubungan tidak ditemukan.');
        f.parents = f.parents.filter((e) => e.id !== id);
        f.partners = f.partners.filter((e) => e.id !== id);
        action = 'Menghapus hubungan keluarga';
      } else throw new HttpError(400, 'Tindakan tidak dikenali.');
      f.audit.push({
        id: randomUUID(),
        at: new Date().toISOString(),
        actor: session.username,
        action,
        person: personId,
      });
      f.audit = f.audit.slice(-1000);
      return { id: personId };
    });
    return json(result);
  } catch (e) {
    return errorResponse(e);
  }
});
