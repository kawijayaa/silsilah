import { familyMeta } from '@/lib/family-meta';
import { redirect } from 'next/navigation';
import { signInPath } from '@/lib/next-path';
import { getSession } from '@/lib/auth';
import FamilyApp from '@/components/FamilyApp';
import { readFamily } from '@/lib/store';
import { summary } from '@/lib/types';
import { withRequestData } from '@/lib/request-data';
export const dynamic = 'force-dynamic';
export default async function MyAccountPage() {
  return withRequestData(async () => {
    const session = await getSession();
    if (!session) redirect(signInPath('/akun'));
    // Admins manage accounts, including their own, on /kelola.
    if (session.role !== 'family') redirect('/kelola/akun');
    const family = await readFamily();
    const person = family.people.find((p) => p.id === session.personId && !p.archived);
    return (
      <FamilyApp
        initialMeta={familyMeta(family, session)}
        initialPage="account"
        ownPersonId={session.personId}
        memberIds={session.memberIds}
        role={session.role}
        username={session.username}
        defaultPerson={person ? summary(person) : undefined}
      />
    );
  })();
}
