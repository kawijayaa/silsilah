import { modeFromWord, openedFromWord, RELATIONS_PAGE, upgradeAddress } from '@/lib/addresses';
import { familyMeta } from '@/lib/family-meta';
import { redirect } from 'next/navigation';
import { signInPath } from '@/lib/next-path';
import { getSession } from '@/lib/auth';
import FamilyApp from '@/components/FamilyApp';
import { readFamily } from '@/lib/store';
import { summary } from '@/lib/types';
import { withRequestData } from '@/lib/request-data';
export const dynamic = 'force-dynamic';
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{
    halaman?: string;
    fokus?: string;
    acuan?: string;
    tampilan?: string;
    generasi?: string;
    cabang?: string;
    buka?: string | string[];
    dengan?: string;
  }>;
}) {
  return withRequestData(async () => {
    const params = await searchParams;
    const open = [params.buka || []].flat();
    const address = new URLSearchParams(
      Object.entries(params).flatMap(([key, value]) =>
        [value || []].flat().map((item) => [key, item]),
      ),
    );
    const upgraded = upgradeAddress(address);
    if (upgraded) redirect(`/?${upgraded}`);
    const query = address.toString();
    const path = query ? `/?${query}` : '/';
    const session = await getSession();
    if (!session) redirect(signInPath(path));
    if (params.halaman === 'permintaan' && session.role === 'admin') redirect('/permintaan');
    const family = await readFamily();
    const person = family.people.find((p) => p.id === session.personId && !p.archived);
    const target = family.people.find((p) => p.id === params.fokus && !p.archived);
    // A shared link restores the whole view; invalid values fall back to defaults.
    const linkedReference = family.people.find((p) => p.id === params.acuan && !p.archived);
    const mode = modeFromWord(params.tampilan);
    const depth = params.generasi ? Number(params.generasi) : NaN;
    const branch = (family.branches || []).some((item) => item.id === params.cabang)
      ? params.cabang
      : undefined;
    if (session.role === 'family' && !person) redirect(signInPath(path, '/masuk/siapa'));
    return (
      <FamilyApp
        initialMeta={familyMeta(family, session)}
        initialPage={params.halaman === RELATIONS_PAGE ? 'relations' : 'tree'}
        initialTarget={target ? summary(target) : undefined}
        initialReference={linkedReference ? summary(linkedReference) : undefined}
        initialView={{
          mode,
          depth: Number.isInteger(depth) && depth >= 0 && depth <= 6 ? depth : undefined,
          branch,
          open: open.map(openedFromWord),
          compared: family.people.find((p) => p.id === params.dengan && !p.archived)?.id,
        }}
        ownPersonId={session.personId}
        memberIds={session.memberIds}
        role={session.role}
        username={session.username}
        defaultPerson={person ? summary(person) : undefined}
      />
    );
  })();
}
