'use client';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import Brand from '@/components/Brand';
import { usePreferences } from '@/components/Preferences';
export default function NotFound() {
  const { t } = usePreferences();
  return (
    <main className="recovery-page">
      <section className="recovery-card">
        <Link href="/" className="brand">
          <Brand size={28} />
        </Link>
        <h1>{t('Halaman tidak ditemukan')}</h1>
        <p>{t('Halaman ini tidak tersedia atau sudah dipindahkan.')}</p>
        <Button asChild>
          <Link href="/">{t('Kembali ke silsilah')}</Link>
        </Button>
      </section>
    </main>
  );
}
