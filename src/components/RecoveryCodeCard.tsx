'use client';
import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePreferences } from './Preferences';
import { QrImage } from './ShareLink';
/** Shown once, to be printed and kept at home. Printing hides everything else on the page. */
export default function RecoveryCodeCard({ code, name }: { code: string; name: string }) {
  const { t } = usePreferences();
  const site = typeof window === 'undefined' ? '' : window.location.origin;
  // Shorter to type from paper; browsers add the protocol themselves.
  const address = site.replace(/^https?:\/\//, '');
  return (
    <div className="recovery-code">
      <div className="code-card">
        {/* On screen the section heading already says this. */}
        <h4>{t('Kode pemulihan silsilah')}</h4>
        <strong>{name}</strong>
        <QrImage value={`${site}/masuk/pemulihan#${code}`} label={t('Kode QR pemulihan')} />
        <p className="recovery-digits">{code}</p>
        <ol>
          <li>{t('Pindai kode QR dengan kamera ponsel.')}</li>
          <li>{t(`Atau buka ${address}/masuk/pemulihan lalu ketik kode di atas.`)}</li>
          <li>{t('Kode hanya bisa dipakai sekali. Simpan di rumah bersama surat penting.')}</li>
        </ol>
      </div>
      <p className="code-card-note">
        {t('Kode ini hanya ditampilkan sekali. Jangan difoto atau dikirim lewat pesan.')}
      </p>
      <Button type="button" variant="outline" onClick={() => window.print()}>
        <Printer size={16} />
        {t('Cetak kode')}
      </Button>
    </div>
  );
}
