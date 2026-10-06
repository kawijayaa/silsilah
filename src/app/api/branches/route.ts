import { NextRequest } from 'next/server';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { withRequestData } from '@/lib/request-data';
import { authorized, body, errorResponse, HttpError, json, originCheck } from '@/lib/http';
import { mutateFamily } from '@/lib/store';
import { sessionValid } from '@/lib/auth';
import { branchSchema, deleteBranch, saveBranch } from '@/lib/branches';
export const runtime = 'nodejs';
export const POST = withRequestData(async (req: NextRequest) => {
  try {
    originCheck(req);
    const session = await authorized(true),
      input = await body(req);
    const action = z.enum(['save', 'delete']).parse(input.action);
    const result = await mutateFamily((family) => {
      if (!sessionValid(session, family))
        throw new HttpError(401, 'Sesi berakhir. Silakan masuk kembali.');
      const branch =
        action === 'save'
          ? saveBranch(
              family,
              branchSchema
                .omit({ id: true, version: true })
                .extend({
                  id: branchSchema.shape.id.optional(),
                  version: branchSchema.shape.version.optional(),
                })
                .parse(input.branch),
            )
          : deleteBranch(
              family,
              branchSchema.shape.id.parse(input.id),
              branchSchema.shape.version.parse(input.version),
            );
      family.audit.push({
        id: randomUUID(),
        at: new Date().toISOString(),
        actor: session.username,
        action: `${action === 'save' ? 'Menyimpan' : 'Menghapus'} cabang keluarga ${branch.name}`,
        person: '',
      });
      family.audit = family.audit.slice(-1000);
      return { id: branch.id };
    });
    return json(result);
  } catch (error) {
    return errorResponse(error);
  }
});
