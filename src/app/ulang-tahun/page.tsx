import { redirect } from 'next/navigation';
import FamilyApp from '@/components/FamilyApp';
import { getSession } from '@/lib/auth';
import { familyMeta } from '@/lib/family-meta';
import { signInPath } from '@/lib/next-path';
import { withRequestData } from '@/lib/request-data';
import { readFamily } from '@/lib/store';
import { summary } from '@/lib/types';
export const dynamic = 'force-dynamic';
export default async function BirthdaysPage() {
  return withRequestData(async () => {
    const session = await getSession();
    if (!session) redirect(signInPath('/ulang-tahun'));
    const family = await readFamily();
    const person = family.people.find((p) => p.id === session.personId && !p.archived);
    return (
      <FamilyApp
        initialMeta={familyMeta(family, session)}
        initialPage="birthdays"
        ownPersonId={session.personId}
        memberIds={session.memberIds}
        role={session.role}
        username={session.username}
        defaultPerson={person ? summary(person) : undefined}
      />
    );
  })();
}
