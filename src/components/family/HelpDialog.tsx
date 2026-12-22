'use client';
import { Button } from '@/components/ui/button';
import { usePreferences } from '../Preferences';
import { Modal } from '../shared';

const topics = [
  [
    'Cari seseorang',
    'Ketik nama atau nama panggilan pada kotak pencarian. Semua cabang keluarga ikut dicari.',
  ],
  [
    'Jelajahi silsilah',
    'Silsilah dibuka pada keluarga terdekat. Tekan tombol pada kartu, misalnya “3 anak”, untuk menambah kerabat. Pilih Daftar untuk membaca keluarga sebagai daftar.',
  ],
  [
    'Lihat dari sisi orang lain',
    'Pilih “Lihat dari …” pada profil seseorang. Sebutan hubungan di setiap kartu akan mengikuti orang itu.',
  ],
  [
    'Cari hubungan',
    'Pilih seseorang pada Cari hubungan untuk melihat apa hubungannya dengan Anda. Jawabannya juga ada di setiap profil.',
  ],
  [
    'Ulang tahun',
    'Buka Ulang tahun di menu untuk melihat siapa yang berulang tahun hari ini dan bulan-bulan berikutnya.',
  ],
] as const;

export default function HelpDialog({ onClose }: { onClose: () => void }) {
  const { t } = usePreferences();
  return (
    <Modal title={t('Panduan singkat')} onClose={onClose}>
      <dl className="help-list">
        {topics.map(([title, text]) => (
          <div key={title}>
            <dt>{t(title)}</dt>
            <dd>{t(text)}</dd>
          </div>
        ))}
      </dl>
      <Button className="w-full" onClick={onClose}>
        {t('Tutup')}
      </Button>
    </Modal>
  );
}
