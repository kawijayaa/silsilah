'use client';
import { useEffect, useState } from 'react';
import { Fingerprint, KeyRound, LifeBuoy, Smartphone, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatTimestamp } from '@/lib/dates';
import { accessText, type AccessEventView } from './AccessNotice';
import { confirmAction } from './Confirmation';
import { addPasskey, passkeyError, screenLockAvailable } from './passkey-client';
import { usePreferences } from './Preferences';
import RecoveryCodeCard from './RecoveryCodeCard';
import { withFreshIdentity } from './Reauth';
import { api } from './shared';
import ShareLink, { inviteUrl } from './ShareLink';
type Contact = { accountId: string; name: string };
type Overview = {
  username: string;
  members: string[];
  household: boolean;
  writable: boolean;
  devices: { id: string; label: string; lastSeenAt: number; current: boolean }[];
  passkeys: { id: string; label: string; createdAt: number }[];
  code: { createdAt: number } | null;
  helpers: Contact[];
  helping: Contact[];
  events: AccessEventView[];
};
/** A relative's own sign-in: this phone's fingerprint, a printed code, and people who can help. */
export default function MyAccess() {
  const { t, locale } = usePreferences();
  const [overview, setOverview] = useState<Overview | null>(null),
    [revision, setRevision] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [lock, setLock] = useState(false),
    [code, setCode] = useState(''),
    [help, setHelp] = useState<{ name: string; link: string } | null>(null);
  const date = (value: number) => formatTimestamp(new Date(value).toISOString(), locale);
  useEffect(() => {
    void screenLockAvailable().then(setLock);
  }, []);
  useEffect(() => {
    let stale = false;
    api<Overview>('/api/akses-saya')
      .then((result) => {
        if (!stale) setOverview(result);
      })
      .catch((e) => {
        if (!stale) setError((e as Error).message);
      });
    return () => {
      stale = true;
    };
  }, [revision]);
  async function run(task: () => Promise<string | void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      setNotice((await task()) || '');
      setRevision((value) => value + 1);
    } catch (e) {
      setError(passkeyError(e));
    } finally {
      setBusy(false);
    }
  }
  const act = <T,>(action: string, id?: string) =>
    api<T>('/api/akses-saya', { method: 'POST', body: JSON.stringify({ action, id }) });
  if (!overview)
    return error ? (
      <div className="error" role="alert">
        {error}
        <Button
          variant="outline"
          onClick={() => {
            setError('');
            setRevision((value) => value + 1);
          }}
        >
          {t('Coba lagi')}
        </Button>
      </div>
    ) : (
      <Skeleton className="skeleton skeleton-panel" role="status" aria-label={t('Memuat akun…')} />
    );
  const name = overview.members.join(', ') || overview.username;
  return (
    <div className="device-access my-access">
      <p>
        {t(overview.household ? 'Akun rumah tangga untuk' : 'Akun untuk')} <strong>{name}</strong>
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{t(notice)}</p>}
      <section>
        <h2>
          <Fingerprint size={20} aria-hidden="true" /> {t('Sidik jari dan wajah')}
        </h2>
        {overview.household ? (
          <p className="muted">
            {t(
              'Tidak tersedia untuk ponsel yang dipakai bersama. Ponsel ini tetap masuk tanpa sidik jari.',
            )}
          </p>
        ) : (
          <>
            <p className="muted">
              {t('Masuk kembali dengan kunci layar ponsel, tanpa mengingat kata sandi.')}
            </p>
            {overview.passkeys.map((passkey) => (
              <div className="account-row" key={passkey.id}>
                <div>
                  <strong>{passkey.label}</strong>
                  <small>{t(`Didaftarkan ${date(passkey.createdAt)}`)}</small>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  className="text-destructive"
                  disabled={busy || !overview.writable}
                  aria-label={t(`Hapus sidik jari ${passkey.label}`)}
                  onClick={async () => {
                    if (
                      await confirmAction(
                        t(
                          `Hapus sidik jari ${passkey.label}? Perangkat itu tidak dapat masuk dengannya lagi.`,
                        ),
                        { title: 'Hapus sidik jari', action: 'Hapus', danger: true },
                      )
                    )
                      await run(async () => {
                        await withFreshIdentity(() => act('delete-passkey', passkey.id));
                      });
                  }}
                >
                  <Trash2 size={18} />
                </Button>
              </div>
            ))}
            {lock ? (
              <Button
                disabled={busy || !overview.writable || overview.passkeys.length >= 10}
                onClick={() =>
                  run(async () => {
                    await withFreshIdentity(addPasskey);
                    return 'Sidik jari ditambahkan.';
                  })
                }
              >
                {t('Tambah sidik jari di perangkat ini')}
              </Button>
            ) : (
              <p className="muted">
                {t('Aktifkan kunci layar di pengaturan ponsel untuk memakai fitur ini.')}
              </p>
            )}
          </>
        )}
      </section>
      <section>
        <h2>
          <KeyRound size={20} aria-hidden="true" /> {t('Kode pemulihan di kertas')}
        </h2>
        {code ? (
          <RecoveryCodeCard code={code} name={name} />
        ) : (
          <>
            <p className="muted">
              {overview.code
                ? t(
                    `Kode dibuat ${date(overview.code.createdAt)}. Kode baru menggantikan yang lama.`,
                  )
                : t(
                    'Cetak dan simpan di rumah. Kode ini membuka akun Anda jika ponsel hilang atau rusak.',
                  )}
            </p>
            <Button
              variant={overview.code ? 'outline' : 'default'}
              disabled={busy || !overview.writable}
              onClick={() =>
                run(async () => {
                  setCode(
                    (await withFreshIdentity(() => act<{ code: string }>('create-code'))).code,
                  );
                })
              }
            >
              {t(overview.code ? 'Buat kode baru' : 'Buat kode pemulihan')}
            </Button>
          </>
        )}
      </section>
      <section>
        <h2>
          <LifeBuoy size={20} aria-hidden="true" /> {t('Keluarga yang dapat membantu')}
        </h2>
        {overview.helpers.length ? (
          <p>
            {t('Jika tidak bisa masuk, hubungi:')}{' '}
            <strong>{overview.helpers.map((helper) => helper.name).join('; ')}</strong>
          </p>
        ) : (
          <p className="muted">
            {t('Belum ada. Minta pengelola menunjuk kerabat yang Anda percaya.')}
          </p>
        )}
      </section>
      {!!overview.helping.length && (
        <section>
          <h2>{t('Bantu keluarga masuk')}</h2>
          <p className="muted">
            {t(
              'Pastikan Anda berbicara langsung dengan orangnya. Tautan berlaku 30 menit untuk satu ponsel.',
            )}
          </p>
          {overview.helping.map((relative) => (
            <Button
              key={relative.accountId}
              variant="outline"
              disabled={busy || !overview.writable}
              onClick={() =>
                run(async () => {
                  const { token } = await withFreshIdentity(() =>
                    act<{ token: string }>('help', relative.accountId),
                  );
                  setHelp({ name: relative.name, link: inviteUrl(token) });
                })
              }
            >
              {t(`Bantu ${relative.name}`)}
            </Button>
          ))}
          {help && (
            <>
              <h3>{t(`Tautan masuk untuk ${help.name}`)}</h3>
              <ShareLink
                link={help.link}
                message={t(
                  `Ini tautan masuk silsilah keluarga untuk Anda (berlaku 30 menit): ${help.link}`,
                )}
                note="Tautan berlaku 30 menit dan hanya untuk satu ponsel."
              />
            </>
          )}
        </section>
      )}
      <section>
        <h2>
          <Smartphone size={20} aria-hidden="true" /> {t('Perangkat yang masuk')}
        </h2>
        {!overview.devices.length && <p className="muted">{t('Belum ada perangkat.')}</p>}
        {overview.devices.map((device) => (
          <div className="account-row" key={device.id}>
            <div>
              <strong>{device.label}</strong>
              <small>
                {device.current ? (
                  <Badge variant="secondary">{t('Perangkat ini')}</Badge>
                ) : (
                  t(`Terakhir dipakai ${date(device.lastSeenAt)}`)
                )}
              </small>
            </div>
            {!device.current && (
              <Button
                variant="destructiveOutline"
                disabled={busy || !overview.writable}
                aria-label={t(`Keluarkan ${device.label}`)}
                onClick={async () => {
                  if (
                    await confirmAction(t(`Keluarkan ${device.label} dari akun Anda?`), {
                      title: 'Keluarkan perangkat',
                      action: 'Keluarkan',
                      danger: true,
                    })
                  )
                    await run(async () => {
                      await act('revoke', device.id);
                      return 'Perangkat dikeluarkan.';
                    });
                }}
              >
                {t('Keluarkan')}
              </Button>
            )}
          </div>
        ))}
      </section>
      {!!overview.events.length && (
        <section>
          <h2>{t('Aktivitas akun')}</h2>
          <ul className="access-events">
            {overview.events.map((event) => (
              <li key={event.id}>
                {t(accessText(event))}
                <small className="muted">{date(event.createdAt)}</small>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
