'use client';
import Link from 'next/link';
import { TreePine } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePreferences } from '@/components/Preferences';
export default function NotFound() {
  const { t } = usePreferences();
  return (
    <main className="recovery-page">
      <section className="recovery-card">
        <Link href="/" className="brand">
          <TreePine size={28} />
          <span>silsilah.</span>
        </Link>
        <h1>{t('Halaman tidak ditemukan')}</h1>
        <p>{t('Halaman ini tidak tersedia atau sudah dipindahkan.')}</p>
        <Button asChild className="button primary">
          <Link href="/">{t('Kembali ke silsilah')}</Link>
        </Button>
      </section>
    </main>
  );
}
