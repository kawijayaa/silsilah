import { NextRequest, NextResponse } from 'next/server';
import { getSession, sameOrigin } from './auth';
import { describeIssues } from './field-errors';
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    /** Machine-readable reason the client can act on, e.g. `reauth`. */
    public code?: string,
  ) {
    super(message);
  }
}
export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
}
export async function authorized(admin = false) {
  const session = await getSession();
  if (!session) throw new HttpError(401, 'Silakan masuk untuk melihat keluarga.');
  if (admin && session.role !== 'admin')
    throw new HttpError(403, 'Hanya pengelola yang dapat mengubah data.');
  return session;
}
export function originCheck(request: NextRequest) {
  if (!sameOrigin(request)) throw new HttpError(403, 'Permintaan tidak diizinkan.');
}
export async function body(request: NextRequest, max = 1200000) {
  // Stop reading at the limit: buffering first would let unauthenticated
  // requests (e.g. login) hold arbitrarily large bodies in memory.
  const tooLarge = () => new HttpError(413, 'Ukuran data terlalu besar.');
  if (Number(request.headers.get('content-length')) > max) throw tooLarge();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (request.body) {
    const reader = request.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        await reader.cancel().catch(() => {});
        throw tooLarge();
      }
      chunks.push(value);
    }
  }
  const text = Buffer.concat(chunks).toString('utf8');
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'Data tidak dapat dibaca.');
  }
}
export function errorResponse(error: unknown) {
  if (error instanceof HttpError)
    return json(
      { error: error.message, ...(error.code ? { code: error.code } : {}) },
      error.status,
    );
  if (error instanceof Error && error.name === 'ZodError')
    return json(describeIssues((error as Error & { issues?: [] }).issues), 400);
  console.error('Request failed:', error instanceof Error ? error.name : 'unknown');
  return json(
    { error: 'Permintaan belum berhasil. Silakan coba lagi atau hubungi pengelola.' },
    500,
  );
}
