import type { Session } from './types';
export function canChooseIdentity(session: Pick<Session, 'role' | 'memberIds'>, id: string) {
  return session.role === 'admin' || session.memberIds == null || session.memberIds.includes(id);
}
/** For now, a family account with no assigned members may request changes to any profile. */
export function canRequestProfileChange(
  session: Pick<Session, 'role' | 'memberIds' | 'personId'>,
  id: string,
) {
  return (
    session.role === 'family' && (!session.memberIds?.length || session.memberIds.includes(id))
  );
}
