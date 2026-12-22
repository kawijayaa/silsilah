'use client';
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, MessageCircle } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { usePreferences } from './Preferences';
/** The secret stays in the fragment, so servers and link previews never see it. */
export const inviteUrl = (token: string) => `${window.location.origin}/masuk/undangan#${token}`;
export function QrImage({ value, label }: { value: string; label: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let stale = false;
    QRCode.toDataURL(value, { margin: 1, width: 440 }).then((url) => {
      if (!stale) setSrc(url);
    });
    return () => {
      stale = true;
    };
  }, [value]);
  return src ? <img src={src} alt={label} /> : null;
}
export function LinkActions({ link, message }: { link: string; message: string }) {
  const { t } = usePreferences();
  const [notice, setNotice] = useState('');
  return (
    <>
      <div className="invite-actions">
        <Button
          variant="outline"
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link);
              setNotice('Tautan disalin.');
            } catch {
              setNotice('Salin tautan secara manual.');
            }
          }}
        >
          <Copy size={16} />
          {t('Salin tautan')}
        </Button>
        <a
          className={buttonVariants({ variant: 'outline' })}
          href={`https://wa.me/?text=${encodeURIComponent(message)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          <MessageCircle size={16} />
          {t('Kirim lewat WhatsApp')}
        </a>
      </div>
      {notice && <p role="status">{t(notice)}</p>}
    </>
  );
}
/** An invite link as a QR code, text and share buttons, with advice against scam look-alikes. */
export default function ShareLink({
  link,
  message,
  note,
}: {
  link: string;
  message: string;
  note: string;
}) {
  const { t } = usePreferences();
  return (
    <div className="invite-qr">
      <QrImage value={link} label={t('Kode QR undangan')} />
      <input
        readOnly
        value={link}
        aria-label={t('Tautan undangan')}
        onFocus={(e) => e.target.select()}
      />
      <LinkActions link={link} message={message} />
      <p className="scam-note">
        {t(
          'Telepon dulu sebelum mengirim tautan, atau tunjukkan kode QR langsung. Banyak penipuan memakai pesan undangan, jadi keluarga Anda perlu tahu ini benar dari Anda.',
        )}
      </p>
      <small className="muted">{t(note)}</small>
    </div>
  );
}
