import { config, isDemo } from '@/lib/auth';
import Login from '@/components/Login';
export const dynamic = 'force-dynamic';
export default function AdminSignIn() {
  let configured = true;
  try {
    config();
  } catch {
    configured = false;
  }
  return <Login demo={isDemo()} configured={configured} initialAdmin />;
}
