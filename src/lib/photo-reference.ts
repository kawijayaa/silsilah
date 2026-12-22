/** Internal reference; never a public or signed URL. */
export function isStoredPhoto(photo: string) {
  return /^storage:profiles\/[a-f0-9]{64}\.webp$/.test(photo);
}
export function photoPath(photo: string, thumbnail = false) {
  if (!isStoredPhoto(photo)) throw new Error('Invalid photo reference');
  const path = photo.slice('storage:'.length);
  return thumbnail ? path.replace('profiles/', 'thumbnails/') : path;
}
export function photoSource(photo: string, size: 'profile' | 'thumbnail' = 'profile') {
  return isStoredPhoto(photo)
    ? `/api/foto?foto=${encodeURIComponent(photo)}&ukuran=${size === 'thumbnail' ? 'kecil' : 'besar'}`
    : photo;
}
