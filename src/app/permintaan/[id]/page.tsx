import { familyMeta } from '@/lib/family-meta';
import { redirect, notFound } from 'next/navigation';
import { signInPath } from '@/lib/next-path';
import { getSession } from '@/lib/auth';
import FamilyApp from '@/components/FamilyApp';
import { readFamily } from '@/lib/store';
import { summary } from '@/lib/types';
import { withRequestData } from '@/lib/request-data';
export const dynamic = 'force-dynamic';
export default async function RequestDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withRequestData(async () => {
    const session = await getSession();
    if (!session) redirect(signInPath(`/permintaan/${encodeURIComponent(id)}`));
    if (session.role !== 'admin') redirect('/');
    const family = await readFamily();
    if (!family.profileRequests?.some((request) => request.id === id)) notFound();
    const person = family.people.find((p) => p.id === session.personId && !p.archived);
    return (
      <FamilyApp
        initialMeta={familyMeta(family, session)}
        initialPage="requests"
        requestId={id}
        ownPersonId={session.personId}
        role={session.role}
        username={session.username}
        defaultPerson={person ? summary(person) : undefined}
      />
    );
  })();
}
