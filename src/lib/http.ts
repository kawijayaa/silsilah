import { NextRequest, NextResponse } from 'next/server';
import { getSession, sameOrigin } from './auth';
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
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
  const text = await request.text();
  if (Buffer.byteLength(text) > max) throw new HttpError(413, 'Ukuran data terlalu besar.');
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'Data tidak dapat dibaca.');
  }
}
export function errorResponse(error: unknown) {
  if (error instanceof HttpError) return json({ error: error.message }, error.status);
  if (error instanceof Error && error.name === 'ZodError')
    return json({ error: 'Periksa kembali isian formulir.' }, 400);
  console.error('Request failed:', error instanceof Error ? error.name : 'unknown');
  return json(
    { error: 'Permintaan belum berhasil. Silakan coba lagi atau hubungi pengelola.' },
    500,
  );
}
