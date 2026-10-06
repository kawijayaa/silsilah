import { familyMeta } from '@/lib/family-meta';
import { redirect } from 'next/navigation';
import { getSession, isDemo } from '@/lib/auth';
import FamilyApp from '@/components/FamilyApp';
import { readFamily } from '@/lib/store';
import { summary } from '@/lib/types';
import { withRequestData } from '@/lib/request-data';
export const dynamic = 'force-dynamic';
export default async function ManagementPage() {
  return withRequestData(async () => {
    const session = await getSession();
    if (!session) redirect('/masuk');
    if (session.role !== 'admin') redirect('/');
    const family = await readFamily();
    const person = family.people.find((p) => p.id === session.personId && !p.archived);
    return (
      <FamilyApp
        initialMeta={familyMeta(family, session)}
        initialPage="manage"
        ownPersonId={session.personId}
        role={session.role}
        username={session.username}
        demo={isDemo()}
        defaultPerson={person ? summary(person) : undefined}
      />
    );
  })();
}
