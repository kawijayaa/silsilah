/** Members opened lately on this device, newest first. Only ids are kept, never names. */
const KEY = 'silsilah_recent:';
const LIMIT = 8;
export function recentPeople(username: string): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY + username) || '[]');
    return Array.isArray(stored) ? stored.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}
export function rememberPerson(username: string, id: string) {
  try {
    const next = [id, ...recentPeople(username).filter((other) => other !== id)].slice(0, LIMIT);
    localStorage.setItem(KEY + username, JSON.stringify(next));
  } catch {}
}
