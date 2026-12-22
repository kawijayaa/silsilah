import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { safeNextPath, signInPath } from '@/lib/next-path';
import Identify from '@/components/Identify';
import { readFamily } from '@/lib/store';
import { summary } from '@/lib/types';
export default async function IdentifyPage({
  searchParams,
}: {
  searchParams: Promise<{ lanjut?: string | string[]; next?: string | string[] }>;
}) {
  // `next` is what this was called before addresses were in Indonesian.
  const { lanjut, next: old } = await searchParams;
  const next = safeNextPath(lanjut ?? old);
  const session = await getSession();
  if (!session) redirect(signInPath(next));
  if (session.role === 'family' && session.memberIds?.length === 1 && session.personId)
    redirect(next || '/');
  const person = (await readFamily()).people.find((p) => p.id === session.personId && !p.archived);
  return <Identify initialPerson={person ? summary(person) : undefined} next={next} />;
}
