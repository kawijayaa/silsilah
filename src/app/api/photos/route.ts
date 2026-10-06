import { NextRequest } from 'next/server';
import { authorized, errorResponse, HttpError } from '@/lib/http';
import { readFamily } from '@/lib/store';
import { withRequestData } from '@/lib/request-data';
import { canViewPhoto, signedPhotoUrl } from '@/lib/photo-store';
import { isStoredPhoto } from '@/lib/photo-reference';
export const runtime = 'nodejs';
export const GET = withRequestData(async (request: NextRequest) => {
  try {
    const session = await authorized(),
      family = await readFamily();
    const photo = request.nextUrl.searchParams.get('photo') || '';
    if (!isStoredPhoto(photo) || !canViewPhoto(family, session, photo))
      throw new HttpError(404, 'Foto tidak tersedia.');
    const url = await signedPhotoUrl(
      photo,
      request.nextUrl.searchParams.get('size') === 'thumbnail',
    );
    return new Response(null, {
      status: 302,
      headers: {
        Location: url,
        'Cache-Control': 'private, no-store',
        'Referrer-Policy': 'no-referrer',
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
});
