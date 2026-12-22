'use client';
import Link from 'next/link';
import { useTransition } from 'react';
import { Button } from '@/components/ui/button';
import Brand from '@/components/Brand';
import { usePreferences } from '@/components/Preferences';
export default function ErrorPage({
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const { t } = usePreferences();
  const [pending, startTransition] = useTransition();
  return (
    <main className="recovery-page">
      <section className="recovery-card" role="alert">
        <Link href="/" className="brand">
          <Brand size={28} />
        </Link>
        <h1>{t('Halaman gagal dimuat')}</h1>
        <p>{t('Coba lagi atau kembali ke silsilah.')}</p>
        <div className="recovery-actions">
          <Button
            disabled={pending}
            aria-busy={pending}
            onClick={() => startTransition(() => retry())}
          >
            {t(pending ? 'Memuat…' : 'Coba lagi')}
          </Button>
          <Button asChild variant="outline">
            <Link href="/">{t('Kembali ke silsilah')}</Link>
          </Button>
        </div>
      </section>
    </main>
  );
}
