import { redirect } from 'next/navigation';
import { config, getSession, isDemo } from '@/lib/auth';
import { safeNextPath } from '@/lib/next-path';
import Login from '@/components/Login';
export const dynamic = 'force-dynamic';
export default async function SignIn({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const next = safeNextPath((await searchParams).next);
  let configured = true;
  try {
    config();
  } catch {
    configured = false;
  }
  if (configured && (await getSession())) redirect(next || '/');
  return <Login demo={isDemo()} configured={configured} next={next} />;
}
