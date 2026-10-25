import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import Identify from '@/components/Identify';
import { readFamily } from '@/lib/store';
import { summary } from '@/lib/types';
export default async function IdentifyPage() {
  const session = await getSession();
  if (!session) redirect('/masuk');
  if (session.role === 'family' && session.memberIds?.length === 1 && session.personId)
    redirect('/');
  const person = (await readFamily()).people.find((p) => p.id === session.personId && !p.archived);
  return <Identify initialPerson={person ? summary(person) : undefined} />;
}
