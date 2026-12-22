import { familyMeta } from '@/lib/family-meta';
import { redirect } from 'next/navigation';
import { signInPath } from '@/lib/next-path';
import { getSession } from '@/lib/auth';
import FamilyApp from '@/components/FamilyApp';
import { readFamily } from '@/lib/store';
import { summary } from '@/lib/types';
import { withRequestData } from '@/lib/request-data';
export const dynamic = 'force-dynamic';
export default async function ProposalsPage({
  searchParams,
}: {
  searchParams: Promise<{ kerabat?: string | string[]; of?: string | string[] }>;
}) {
  // `of` is what this was called before addresses were in Indonesian.
  const { kerabat, of = kerabat } = await searchParams;
  return withRequestData(async () => {
    const session = await getSession();
    if (!session)
      redirect(
        signInPath(
          typeof of === 'string' ? `/usulan?kerabat=${encodeURIComponent(of)}` : '/usulan',
        ),
      );
    // Admins add members directly and review proposals on /permintaan.
    if (session.role !== 'family') redirect('/permintaan');
    const family = await readFamily();
    const active = family.people.filter((p) => !p.archived);
    const person = active.find((p) => p.id === session.personId);
    const relative = typeof of === 'string' ? active.find((p) => p.id === of) : undefined;
    return (
      <FamilyApp
        initialMeta={familyMeta(family, session)}
        initialPage="proposals"
        proposalRelative={relative ? summary(relative) : undefined}
        ownPersonId={session.personId}
        memberIds={session.memberIds}
        role={session.role}
        username={session.username}
        defaultPerson={person ? summary(person) : undefined}
      />
    );
  })();
}
