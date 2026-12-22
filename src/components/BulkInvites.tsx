'use client';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import type { FamilyMeta } from '@/lib/family-meta';
import { formatFamilyName } from '@/lib/i18n';
import { usePreferences } from './Preferences';
import { api, Modal } from './shared';
import { inviteUrl, LinkActions, QrImage } from './ShareLink';
type Candidate = { id: string; name: string; age: number | null };
type Invite = { name: string; username: string; token: string };
const LIMIT = 30;
/** One passwordless account and invite link per chosen member, a branch at a time. */
export default function BulkInvites({ onClose }: { onClose: (created: boolean) => void }) {
  const { t, locale } = usePreferences();
  const [branches, setBranches] = useState<FamilyMeta['branches']>([]),
    [branch, setBranch] = useState(''),
    [people, setPeople] = useState<Candidate[] | null>(null),
    [chosen, setChosen] = useState<string[]>([]),
    [invites, setInvites] = useState<Invite[] | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    api<FamilyMeta>('/api/family?kind=meta', { silent: true })
      .then((meta) => setBranches(meta.branches))
      .catch(() => {});
  }, []);
  useEffect(() => {
    let stale = false;
    setPeople(null);
    setChosen([]);
    setError('');
    api<{ people: Candidate[] }>(
      `/api/accounts?kind=candidates&branch=${encodeURIComponent(branch)}`,
    )
      .then((result) => {
        if (!stale) setPeople(result.people);
      })
      .catch((e) => {
        if (!stale) setError((e as Error).message);
      });
    return () => {
      stale = true;
    };
  }, [branch]);
  async function create() {
    setBusy(true);
    setError('');
    try {
      const result = await api<{ invites: Invite[] }>('/api/accounts', {
        method: 'POST',
        body: JSON.stringify({ action: 'bulk', personIds: chosen }),
      });
      setInvites(result.invites);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={t('Undang banyak anggota')} onClose={() => onClose(!!invites)} busy={busy}>
      <div className="device-access">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {invites ? (
          <>
            <p className="scam-note">
              {t(
                'Tautan hanya ditampilkan sekali dan berlaku 3 hari. Telepon dulu sebelum mengirim, agar tidak dikira penipuan.',
              )}
            </p>
            {invites.map((invite) => {
              const link = inviteUrl(invite.token);
              return (
                <details className="bulk-invite" key={invite.username}>
                  <summary>{invite.name}</summary>
                  <QrImage value={link} label={t(`Kode QR untuk ${invite.name}`)} />
                  <LinkActions
                    link={link}
                    message={t(
                      `Buka tautan ini di ponsel Anda untuk masuk ke silsilah keluarga (berlaku 3 hari, satu perangkat): ${link}`,
                    )}
                  />
                </details>
              );
            })}
            <Button onClick={() => onClose(true)}>{t('Selesai')}</Button>
          </>
        ) : (
          <>
            <p className="muted">
              {t(
                'Buat akun hanya untuk orang yang akan masuk dengan ponselnya sendiri. Anak tanpa ponsel cukup lewat akun orang tuanya.',
              )}
            </p>
            {!!branches.length && (
              <NativeSelect
                aria-label={t('Cabang keluarga')}
                value={branch}
                onChange={(event) => setBranch(event.target.value)}
              >
                <option value="">{t('Semua cabang')}</option>
                {branches.map((item) => (
                  <option key={item.id} value={item.id}>
                    {formatFamilyName(item.name, locale)}
                  </option>
                ))}
              </NativeSelect>
            )}
            {people && !people.length && (
              <p className="muted">{t('Semua anggota di sini sudah memiliki akun.')}</p>
            )}
            <div className="helper-options">
              {people?.map((person) => (
                <Label className="checkbox" key={person.id}>
                  <Checkbox
                    checked={chosen.includes(person.id)}
                    disabled={busy || (chosen.length >= LIMIT && !chosen.includes(person.id))}
                    onCheckedChange={(value) =>
                      setChosen((ids) =>
                        value === true ? [...ids, person.id] : ids.filter((id) => id !== person.id),
                      )
                    }
                  />
                  <span>
                    {person.name}
                    {person.age !== null && (
                      <small className="muted"> · {t(`${person.age} tahun`)}</small>
                    )}
                  </span>
                </Label>
              ))}
            </div>
            <Button disabled={busy || !chosen.length} aria-busy={busy} onClick={create}>
              {t(`Buat ${chosen.length} undangan`)}
            </Button>
            <small className="muted">{t('Maksimal 30 sekaligus.')}</small>
          </>
        )}
      </div>
    </Modal>
  );
}
