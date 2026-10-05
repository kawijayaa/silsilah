import { NextRequest } from 'next/server';
import { z } from 'zod';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { authorized, body, errorResponse, HttpError, json, originCheck } from '@/lib/http';
import { readFamily, mutateFamily } from '@/lib/store';
import { sessionValid } from '@/lib/auth';
import { personSchema, validateDate } from '@/lib/validation';
import { submitProfileRequest, reviewProfileRequest } from '@/lib/profile-requests';
export const runtime = 'nodejs';
export async function GET() {
  try {
    const session = await authorized();
    const f = await readFamily();
    const requests = (f.profileRequests || []).filter(
      (r) =>
        session.role === 'admin' ||
        (r.personId === session.personId &&
          (r.userId ? r.userId === session.userId : r.username === session.username)),
    );
    return json({
      requests: requests
        .map((r) => ({
          ...r,
          personName: f.people.find((p) => p.id === r.personId)?.name || r.before.name,
        }))
        .reverse(),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
export async function POST(req: NextRequest) {
  try {
    originCheck(req);
    const session = await authorized();
    const b = await body(req);
    const action = z.enum(['submit', 'approve', 'reject']).parse(b.action);
    if (action !== 'submit' && session.role !== 'admin')
      throw new HttpError(403, 'Hanya pengelola yang dapat meninjau permintaan.');
    const id = z.string().min(1).max(100).parse(b.id);
    if (action === 'submit' && (session.role !== 'family' || session.personId !== id))
      throw new HttpError(403, 'Anda hanya dapat mengajukan perubahan profil sendiri.');
    const input = action === 'submit' ? personSchema.parse(b.person) : null;
    if (input) {
      validateDate(input.dob);
      if (input.photo) {
        const m = input.photo.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
        if (!m) throw new HttpError(400, 'Gunakan foto JPG, PNG, atau WebP.');
        try {
          const photo = await sharp(Buffer.from(m[2], 'base64'), { limitInputPixels: 20000000 })
            .rotate()
            .resize(600, 600, { fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 78 })
            .toBuffer();
          input.photo = `data:image/webp;base64,${photo.toString('base64')}`;
        } catch {
          throw new HttpError(400, 'Foto tidak dapat dibaca. Gunakan gambar yang lebih kecil.');
        }
      }
    }
    const result = await mutateFamily((f) => {
      if (!sessionValid(session, f))
        throw new HttpError(401, 'Sesi berakhir. Silakan masuk kembali.');
      const r =
        action === 'submit'
          ? submitProfileRequest(f, session, id, input!)
          : reviewProfileRequest(f, session, id, action);
      f.audit.push({
        id: randomUUID(),
        at: new Date().toISOString(),
        actor: session.username,
        action: `${action} permintaan profil ${r.before.name}`,
        person: r.personId,
      });
      f.audit = f.audit.slice(-1000);
      return { id: r.personId, requestId: r.id };
    });
    return json(result);
  } catch (e) {
    return errorResponse(e);
  }
}
