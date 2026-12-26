'use client';
import { useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { formatTimestamp } from '@/lib/dates';
import { usePreferences } from './Preferences';
import { api } from './shared';
export type AccessEventView = {
  id: string;
  kind: string;
  actor: string;
  detail: string;
  deviceId: string | null;
  createdAt: number;
  seen: boolean;
};
export function accessText(event: AccessEventView) {
  switch (event.kind) {
    case 'device-helper':
      return `${event.detail} masuk ke akun Anda dengan bantuan ${event.actor}`;
    case 'device-recovery':
      return `${event.detail} masuk ke akun Anda dengan kode pemulihan`;
    case 'device-passkey':
      return `${event.detail} masuk ke akun Anda dengan sidik jari atau wajah`;
    case 'passkey':
      return `Sidik jari atau wajah ditambahkan di ${event.detail}`;
    case 'code':
      return 'Kode pemulihan baru dibuat';
    default:
      return `${event.detail} masuk ke akun Anda dengan undangan`;
  }
}
/** Tells the account's other devices about a new sign-in, so a stranger's is noticed. */
export default function AccessNotice() {
  const { t, locale } = usePreferences();
  const [events, setEvents] = useState<AccessEventView[]>([]);
  useEffect(() => {
    api<{ events: AccessEventView[] }>('/api/akses-saya?baru=1', { silent: true })
      .then((result) => setEvents(result.events))
      .catch(() => {});
  }, []);
  if (!events.length) return null;
  // Newest first, so the first of each kind carries the latest date.
  const groups = new Map<string, { latest: number; count: number }>();
  for (const event of events) {
    const text = accessText(event),
      group = groups.get(text);
    if (group) group.count++;
    else groups.set(text, { latest: event.createdAt, count: 1 });
  }
  return (
    <div className="access-notice" role="status">
      <ShieldAlert size={22} aria-hidden="true" />
      <div className="access-notice-text">
        <strong>{t('Apakah Anda mengenali aktivitas akun ini?')}</strong>
        <ul>
          {[...groups].map(([text, { latest, count }]) => (
            <li key={text}>
              {t(text)}
              {count > 1 && ` (${count}×)`} ·{' '}
              {formatTimestamp(new Date(latest).toISOString(), locale)}
            </li>
          ))}
        </ul>
      </div>
      <div className="invite-actions">
        <Button
          variant="outline"
          onClick={() => {
            setEvents([]);
            api('/api/akses-saya', {
              method: 'POST',
              body: JSON.stringify({ action: 'seen', ids: events.map((event) => event.id) }),
              silent: true,
            }).catch(() => {});
          }}
        >
          {t('Ya')}
        </Button>
        <a className={buttonVariants({ variant: 'outline' })} href="/akun">
          {t('Tidak, periksa')}
        </a>
      </div>
    </div>
  );
}
