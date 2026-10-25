import { familyMeta } from '@/lib/family-meta';
import { redirect } from 'next/navigation';
import { getSession, isDemo } from '@/lib/auth';
import FamilyApp from '@/components/FamilyApp';
import { readFamily } from '@/lib/store';
import { summary } from '@/lib/types';
import { withRequestData } from '@/lib/request-data';
export const dynamic = 'force-dynamic';
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ tool?: string; target?: string }>;
}) {
  return withRequestData(async () => {
    const params = await searchParams;
    const session = await getSession();
    if (!session) redirect('/masuk');
    if (params.tool === 'requests' && session.role === 'admin') redirect('/permintaan');
    const family = await readFamily();
    const person = family.people.find((p) => p.id === session.personId && !p.archived);
    const target = family.people.find((p) => p.id === params.target && !p.archived);
    if (session.role === 'family' && !person) redirect('/masuk/siapa');
    return (
      <FamilyApp
        initialMeta={familyMeta(family, session)}
        initialPage={
          params.tool === 'requests' && session.role === 'admin'
            ? 'requests'
            : params.tool === 'relations'
              ? 'relations'
              : 'tree'
        }
        initialTarget={target ? summary(target) : undefined}
        ownPersonId={session.personId}
        memberIds={session.memberIds}
        role={session.role}
        username={session.username}
        demo={isDemo()}
        defaultPerson={person ? summary(person) : undefined}
      />
    );
  })();
}
