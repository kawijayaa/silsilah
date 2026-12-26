'use client';
import { useEffect, useRef, useState } from 'react';
import { Check, Link2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import type { Person, Summary } from '@/lib/types';
import DateField, { dateIsValid } from '../DateField';
import { formatDisplayDate } from '@/lib/dates';
import { usePreferences } from '../Preferences';
import { useProgress } from '../progress';
import { api, Field, Modal, PersonPicker } from '../shared';
import type { Profile } from './types';
export default function LinkEditor({
  initialOther,
  person,
  onClose,
  onSaved,
}: {
  initialOther?: Summary;
  person: Person;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t, locale } = usePreferences();

  const [other, setOther] = useState<Summary | null>(initialOther || null),
    [type, setType] = useState('biological'),
    [direction, setDirection] = useState('child'),
    [choice, setChoice] = useState(''),
    [profile, setProfile] = useState<Profile | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [married, setMarried] = useState(''),
    [editingDate, setEditingDate] = useState<{ id: string; value: string } | null>(null),
    [dirty, setDirty] = useState(false),
    [removed, setRemoved] = useState<{ name: string; body: Record<string, string> } | null>(null);
  const marriedInput = useRef<HTMLInputElement>(null),
    editedInput = useRef<HTMLInputElement>(null);
  const load = () =>
    api<Profile>(`/api/keluarga?jenis=profil&id=${encodeURIComponent(person.id)}`)
      .then(setProfile)
      .catch((e) => setError(e.message));
  useEffect(() => {
    load();
  }, [person.id]);
  async function save() {
    if (!other || !choice || other.id === person.id || !dateIsValid(marriedInput)) return;
    setBusy(true);
    setError('');
    try {
      await api('/api/anggota', {
        method: 'POST',
        body: JSON.stringify({
          action: 'link',
          from: direction === 'child' ? person.id : other.id,
          to: direction === 'child' ? other.id : person.id,
          type,
          married,
        }),
      });
      setOther(null);
      setDirty(false);
      onSaved();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  async function remove(id: string) {
    // Keep enough to recreate the link if the admin undoes the removal.
    const parentLink = profile?.links.find((e) => e.id === id),
      partner = profile?.partners.find((e) => e.id === id);
    setBusy(true);
    setError('');
    setRemoved(null);
    try {
      await api('/api/anggota', {
        method: 'POST',
        body: JSON.stringify({ action: 'unlink', linkId: id }),
      });
      if (parentLink)
        setRemoved({
          name: parentLink.person.name,
          body: { from: parentLink.parent, to: parentLink.child, type: parentLink.type },
        });
      else if (partner)
        setRemoved({
          name: partner.person.name,
          body: {
            from: partner.a,
            to: partner.b,
            type: partner.former ? 'former' : 'partner',
            married: partner.married || '',
          },
        });
      onSaved();
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  async function saveDate() {
    if (!editingDate || !dateIsValid(editedInput)) return;
    setBusy(true);
    setError('');
    try {
      await api('/api/anggota', {
        method: 'POST',
        body: JSON.stringify({
          action: 'married',
          linkId: editingDate.id,
          married: editingDate.value,
        }),
      });
      setEditingDate(null);
      onSaved();
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  async function undoRemove() {
    if (!removed) return;
    setBusy(true);
    setError('');
    try {
      await api('/api/anggota', {
        method: 'POST',
        body: JSON.stringify({ action: 'link', ...removed.body }),
      });
      setRemoved(null);
      onSaved();
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  useProgress(dirty || !!other);
  return (
    <Modal title={t('Edit hubungan')} onClose={onClose} busy={busy}>
      <div className="link-form">
        {removed && (
          <div className="profile-feedback" role="status">
            <Check size={18} aria-hidden="true" />
            <span>{t(`Hubungan dengan ${removed.name} dihapus.`)}</span>
            <Button
              size="text"
              variant="link"
              className="toast-undo"
              disabled={busy}
              onClick={undoRemove}
            >
              {t('Urungkan')}
            </Button>
          </div>
        )}
        <div className="link-preview link-members">
          <strong>{person.name}</strong>
          <Link2 size={22} aria-hidden="true" />
          <strong>{other?.name || t('Pilih anggota keluarga')}</strong>
          {other && (
            <Button
              type="button"
              variant="link"
              size="text"
              className="change-member"
              onClick={() => setOther(null)}
            >
              {t('Ganti anggota')}
            </Button>
          )}
        </div>
        {!other ? (
          <PersonPicker
            onSelect={(member) => {
              if (member.id === person.id) {
                setError(t('Pilih anggota lain.'));
                return;
              }
              setError('');
              setOther(member);
            }}
          />
        ) : null}
        <Field label={t('Jenis hubungan')}>
          <p className="link-direction">
            {person.name} → {other?.name || t('Pilih anggota keluarga')}
          </p>
          <NativeSelect
            aria-label={t('Jenis hubungan')}
            required
            value={choice}
            onChange={(e) => {
              const value = e.target.value;
              setChoice(value);
              setDirty(true);
              setDirection(value === 'child' || value === 'ward' ? 'parent' : 'child');
              setType(
                value === 'guardian' || value === 'ward'
                  ? 'guardian'
                  : value === 'partner' || value === 'former'
                    ? value
                    : 'biological',
              );
            }}
          >
            <option value="">{t('Pilih hubungan')}</option>
            <option value="parent">{t('Orang tua dari')}</option>
            <option value="child">{t('Anak dari')}</option>
            <option value="partner">{t('Pasangan')}</option>
            <option value="former">{t('Mantan pasangan')}</option>
            <option value="guardian">{t('Wali dari')}</option>
            <option value="ward">{t('Anak asuh dari')}</option>
          </NativeSelect>
        </Field>
        {(choice === 'parent' || choice === 'child') && (
          <Field label={t('Jenis hubungan orang tua / anak')}>
            <NativeSelect
              aria-label={t('Jenis hubungan orang tua / anak')}
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setDirty(true);
              }}
            >
              <option value="biological">{t('Biologis')}</option>
              <option value="adoptive">{t('Adopsi')}</option>
              <option value="unspecified">{t('Belum dicatat')}</option>
            </NativeSelect>
          </Field>
        )}
        {(choice === 'partner' || choice === 'former') && (
          <DateField
            label="Tanggal menikah"
            value={married}
            onChange={setMarried}
            inputRef={marriedInput}
          />
        )}
        {other && choice && (
          <p className="link-sentence">
            {person.name}{' '}
            {t(
              choice === 'parent'
                ? 'adalah orang tua dari'
                : choice === 'child'
                  ? 'adalah anak dari'
                  : choice === 'guardian'
                    ? 'adalah wali dari'
                    : choice === 'ward'
                      ? 'adalah anak asuh dari'
                      : choice === 'former'
                        ? 'adalah mantan pasangan'
                        : 'adalah pasangan',
            )}{' '}
            {other.name}.
          </p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <Button
          className="w-full"
          aria-busy={busy}
          disabled={!other || !choice || other.id === person.id || busy}
          onClick={save}
        >
          {busy ? t('Menyimpan…') : t('Simpan hubungan')}
        </Button>
        <details className="recorded-relations">
          <summary>{t('Hubungan tercatat')}</summary>
          {profile &&
            [
              ...profile.links.map((e) => ({
                id: e.id,
                name: e.person.name,
                label: e.parent === person.id ? t('Anak') : t('Orang tua / wali'),
                partner: false,
                married: '',
              })),
              ...profile.partners.map((e) => ({
                id: e.id,
                name: e.person.name,
                label:
                  t(e.former ? 'Mantan pasangan' : 'Pasangan') +
                  (e.married ? ` · ${t(`menikah ${formatDisplayDate(e.married, locale)}`)}` : ''),
                partner: true,
                married: e.married || '',
              })),
            ].map((e) => (
              <div className="existing-link" key={e.id}>
                <span>
                  <strong>{e.name}</strong>
                  <small>{e.label}</small>
                </span>
                {e.partner && (
                  <Button
                    size="text"
                    variant="link"
                    aria-label={`${t('Tanggal menikah')}: ${e.name}`}
                    disabled={busy}
                    onClick={() => setEditingDate({ id: e.id, value: e.married })}
                  >
                    {t('Tanggal menikah')}
                  </Button>
                )}
                <Button
                  size="icon"
                  variant="ghost"
                  className="text-destructive"
                  aria-label={t(`Hapus hubungan ${e.name}`)}
                  disabled={busy}
                  onClick={() => remove(e.id)}
                >
                  <Trash2 size={18} />
                </Button>
              </div>
            ))}
          {editingDate && (
            <div className="married-form">
              <DateField
                key={editingDate.id}
                label="Tanggal menikah"
                value={editingDate.value}
                onChange={(value) => setEditingDate({ ...editingDate, value })}
                inputRef={editedInput}
              />
              <Button disabled={busy} onClick={saveDate}>
                {t('Simpan tanggal')}
              </Button>
            </div>
          )}
        </details>
      </div>
    </Modal>
  );
}
