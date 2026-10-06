import { NextRequest } from 'next/server';
import { authorized, errorResponse, HttpError } from '@/lib/http';
import { readFamily } from '@/lib/store';
import { withRequestData } from '@/lib/request-data';
import { canViewPhoto } from '@/lib/photo-store';
import { storedPhotoResponse } from '@/lib/photo-response';
import { isStoredPhoto } from '@/lib/photo-reference';
export const runtime = 'nodejs';
export const GET = withRequestData(async (request: NextRequest) => {
  try {
    const session = await authorized(),
      family = await readFamily();
    const photo = request.nextUrl.searchParams.get('photo') || '';
    if (!isStoredPhoto(photo) || !canViewPhoto(family, session, photo))
      throw new HttpError(404, 'Foto tidak tersedia.');
    return await storedPhotoResponse(
      photo,
      request.nextUrl.searchParams.get('size') === 'thumbnail',
      request.headers,
    );
  } catch (error) {
    return errorResponse(error);
  }
});
