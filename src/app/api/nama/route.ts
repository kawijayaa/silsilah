import { withRequestData } from '@/lib/request-data';
import { NextRequest } from 'next/server';
import { authorized, body, errorResponse, HttpError, json, originCheck } from '@/lib/http';
import { mutateFamily, readFamily } from '@/lib/store';
import { addAudit } from '@/lib/audit';
import { sessionValid } from '@/lib/auth';
import { tidiedNames, tidyFamilyNames } from '@/lib/person-names';
export const runtime = 'nodejs';
/** Members whose recorded names are in capitals, with the spelling they would get. */
export const GET = withRequestData(async () => {
  try {
    await authorized(true);
    const f = await readFamily();
    return json({
      revision: f.revision,
      people: f.people.flatMap((person) => {
        const { nickname: _nickname, ...changes } = tidiedNames(person);
        if (!Object.keys(changes).length) return [];
        return [
          {
            id: person.id,
            before: [person.name, ...(person.nicknames || [])],
            after: [changes.name || person.name, ...(changes.nicknames || person.nicknames || [])],
          },
        ];
      }),
    });
  } catch (e) {
    return errorResponse(e);
  }
});
export const POST = withRequestData(async (req: NextRequest) => {
  try {
    originCheck(req);
    const session = await authorized(true),
      b = await body(req);
    const changed = await mutateFamily((f) => {
      if (!sessionValid(session, f))
        throw new HttpError(401, 'Sesi berakhir. Silakan masuk kembali.');
      // Only what was shown may be changed.
      if (f.revision !== b.revision)
        throw new HttpError(409, 'Data berubah sejak daftar ini dibuat. Periksa lagi daftarnya.');
      const count = tidyFamilyNames(f);
      if (!count) throw new HttpError(400, 'Semua nama sudah rapi.');
      addAudit(f, session.username, `Merapikan penulisan nama ${count} anggota`);
      return count;
    });
    return json({ changed });
  } catch (e) {
    return errorResponse(e);
  }
});
