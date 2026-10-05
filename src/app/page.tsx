import { redirect } from 'next/navigation';
import { getSession, isDemo } from '@/lib/auth';
import FamilyApp from '@/components/FamilyApp';
import { readFamily } from '@/lib/store';
import { summary } from '@/lib/types';
export const dynamic = 'force-dynamic';
export default async function Home() {
  const session = await getSession();
  if (!session) redirect('/masuk');
  const family = await readFamily();
  const person = family.people.find((p) => p.id === session.personId && !p.archived);
  if (session.role === 'family' && !person) redirect('/masuk/siapa');
  return (
    <FamilyApp
      ownPersonId={session.personId}
      role={session.role}
      username={session.username}
      demo={isDemo()}
      defaultPerson={person ? summary(person) : undefined}
    />
  );
}
