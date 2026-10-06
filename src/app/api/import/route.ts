import { withRequestData } from '@/lib/request-data';
import { NextRequest } from 'next/server';
import { randomUUID } from 'node:crypto';
import { authorized, body, errorResponse, HttpError, json, originCheck } from '@/lib/http';
import { mutateFamily, readFamily, writable } from '@/lib/store';
import { prepareImport, optimizeImportPhotos, importSchema } from '@/lib/import-family';
import { sessionValid } from '@/lib/auth';
export const runtime = 'nodejs';
export const POST = withRequestData(async (req: NextRequest) => {
  try {
    originCheck(req);
    const session = await authorized(true);
    if (!writable()) throw new HttpError(403, 'Demo ini hanya dapat dibaca.');
    const input = await body(req, 12 * 1024 * 1024);
    if (!['preview', 'apply'].includes(input.action) || !['merge', 'replace'].includes(input.mode))
      throw new HttpError(400, 'Tindakan tidak dikenali.');
    const family = await readFamily();
    if (!sessionValid(session, family)) throw new HttpError(401, 'Silakan masuk kembali.');
    if (input.action === 'apply' && family.revision !== input.revision)
      throw new HttpError(409, 'Data berubah setelah pratinjau. Periksa impor kembali.');
    const candidate = prepareImport(input.data, family, input.mode);
    const importedIds = new Set(importSchema.parse(input.data).people.map((p) => p.id));
    await optimizeImportPhotos(candidate, importedIds, input.action === 'apply');
    if (input.action === 'preview')
      return json({
        revision: family.revision,
        ...candidate.added,
        names: candidate.people
          .filter((p) => importedIds.has(p.id))
          .slice(0, 8)
          .map((p) => p.name),
      });
    const result = await mutateFamily((f) => {
      if (!sessionValid(session, f)) throw new HttpError(401, 'Silakan masuk kembali.');
      if (f.revision !== input.revision || f.revision !== family.revision)
        throw new HttpError(409, 'Data berubah setelah pratinjau. Periksa impor kembali.');
      if (input.mode === 'replace')
        for (const request of f.profileRequests || []) {
          if (request.status === 'pending') {
            request.status = 'rejected';
            request.rejectionReason =
              'Silsilah diganti melalui impor. Ajukan ulang untuk profil yang berlaku.';
            request.reviewedBy = session.username;
            request.reviewedAt = new Date().toISOString();
          }
        }
      f.branches = candidate.branches;
      f.people = candidate.people;
      f.parents = candidate.parents;
      f.partners = candidate.partners;
      f.audit.push({
        id: randomUUID(),
        at: new Date().toISOString(),
        actor: session.username,
        action: `Impor JSON (${input.mode}): ${candidate.added.people} anggota`,
        person: '',
      });
      f.audit = f.audit.slice(-1000);
      return { ok: true, ...candidate.added };
    });
    return json(result);
  } catch (e) {
    return errorResponse(e);
  }
});
