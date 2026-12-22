import type { Session } from './types';
export function canChooseIdentity(session: Pick<Session, 'role' | 'memberIds'>, id: string) {
  return session.role === 'admin' || session.memberIds == null || session.memberIds.includes(id);
}
/** Choosing an identity proves nothing, so proposing changes needs a link made by an admin. */
export function isLinkedAccount(session: Pick<Session, 'role' | 'memberIds'>) {
  return session.role === 'family' && !!session.memberIds?.length;
}
/** One account for people who share a phone; which of them is using it is self-declared. */
export const isHousehold = (memberIds?: string[] | null) => (memberIds?.length || 0) > 1;
export const MAX_ACCOUNT_MEMBERS = 5;
/** Anyone an admin has linked may point out a mistake in a relative's record; an admin decides. */
export const canSuggest = isLinkedAccount;
export function canRequestProfileChange(
  session: Pick<Session, 'role' | 'memberIds' | 'personId'>,
  id: string,
) {
  return isLinkedAccount(session) && session.memberIds!.includes(id);
}
