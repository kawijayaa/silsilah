import AcceptInvite from '@/components/AcceptInvite';
export const dynamic = 'force-dynamic';
/** A printed recovery code, typed in or scanned (then it arrives in the URL fragment). */
export default function RecoveryPage() {
  return <AcceptInvite recovery />;
}
