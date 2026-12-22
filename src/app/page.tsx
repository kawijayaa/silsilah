import { familyMeta } from '@/lib/family-meta';
import { redirect } from 'next/navigation';
import { signInPath } from '@/lib/next-path';
import { getSession } from '@/lib/auth';
import FamilyApp from '@/components/FamilyApp';
import { treeModes } from '@/components/family/types';
import { readFamily } from '@/lib/store';
import { summary } from '@/lib/types';
import { withRequestData } from '@/lib/request-data';
export const dynamic = 'force-dynamic';
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{
    tool?: string;
    target?: string;
    ref?: string;
    mode?: string;
    depth?: string;
    branch?: string;
    open?: string | string[];
    with?: string;
  }>;
}) {
  return withRequestData(async () => {
    const params = await searchParams;
    const open = [params.open || []].flat();
    const query = new URLSearchParams([
      ...Object.entries(params).filter(
        (entry): entry is [string, string] => entry[0] !== 'open' && typeof entry[1] === 'string',
      ),
      ...open.map((key) => ['open', key]),
    ]).toString();
    const path = query ? `/?${query}` : '/';
    const session = await getSession();
    if (!session) redirect(signInPath(path));
    if (params.tool === 'requests' && session.role === 'admin') redirect('/permintaan');
    const family = await readFamily();
    const person = family.people.find((p) => p.id === session.personId && !p.archived);
    const target = family.people.find((p) => p.id === params.target && !p.archived);
    // A shared link restores the whole view; invalid values fall back to defaults.
    const linkedReference = family.people.find((p) => p.id === params.ref && !p.archived);
    const mode = treeModes.find((item) => item === params.mode);
    const depth = params.depth ? Number(params.depth) : NaN;
    const branch = (family.branches || []).some((item) => item.id === params.branch)
      ? params.branch
      : undefined;
    if (session.role === 'family' && !person) redirect(signInPath(path, '/masuk/siapa'));
    return (
      <FamilyApp
        initialMeta={familyMeta(family, session)}
        initialPage={params.tool === 'relations' ? 'relations' : 'tree'}
        initialTarget={target ? summary(target) : undefined}
        initialReference={linkedReference ? summary(linkedReference) : undefined}
        initialView={{
          mode,
          depth: Number.isInteger(depth) && depth >= 0 && depth <= 6 ? depth : undefined,
          branch,
          open,
          compared: family.people.find((p) => p.id === params.with && !p.archived)?.id,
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
