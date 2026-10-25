import type { Session } from './types';
export function canChooseIdentity(session: Pick<Session, 'role' | 'memberIds'>, id: string) {
  return session.role === 'admin' || session.memberIds == null || session.memberIds.includes(id);
}
export function canRequestProfileChange(
  session: Pick<Session, 'role' | 'memberIds' | 'personId'>,
  id: string,
) {
  return (
    session.role === 'family' &&
    (session.memberIds == null ? session.personId === id : session.memberIds.includes(id))
  );
}
