import { familyMeta } from '@/lib/family-meta';
import { notFound, redirect } from 'next/navigation';
import { signInPath } from '@/lib/next-path';
import { getSession } from '@/lib/auth';
import FamilyApp from '@/components/FamilyApp';
import { readFamily } from '@/lib/store';
import { summary } from '@/lib/types';
import { withRequestData } from '@/lib/request-data';
import { isManageSection, manageHref } from '@/lib/manage-sections';
export const dynamic = 'force-dynamic';
export default async function ManagementPage({
  params,
}: {
  params: Promise<{ section?: string[] }>;
}) {
  const { section = [] } = await params;
  const id = section.join('/');
  if (section.length > 1 || !isManageSection(id)) notFound();
  return withRequestData(async () => {
    const session = await getSession();
    if (!session) redirect(signInPath(manageHref(id)));
    if (session.role !== 'admin') redirect('/');
    const family = await readFamily();
    const person = family.people.find((p) => p.id === session.personId && !p.archived);
    return (
      <FamilyApp
        initialMeta={familyMeta(family, session)}
        initialPage="manage"
        manageSection={id}
        ownPersonId={session.personId}
        role={session.role}
        username={session.username}
        defaultPerson={person ? summary(person) : undefined}
      />
    );
  })();
}
