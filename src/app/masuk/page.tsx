import { redirect } from 'next/navigation';
import { config, getSession, isDemo } from '@/lib/auth';
import Login from '@/components/Login';
export const dynamic = 'force-dynamic';
export default async function SignIn() {
  let configured = true;
  try {
    config();
  } catch {
    configured = false;
  }
  if (configured && (await getSession())) redirect('/');
  return <Login demo={isDemo()} configured={configured} />;
}
