import AcceptInvite from '@/components/AcceptInvite';
export const dynamic = 'force-dynamic';
/** The invite token lives in the URL fragment, so it never reaches server logs or previews. */
export default function InvitePage() {
  return <AcceptInvite />;
}
