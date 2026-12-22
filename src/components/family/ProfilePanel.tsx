'use client';
import { useEffect, useRef, useState } from 'react';
import { Archive, Focus, Link2, Network, Pencil, Plus, UserPlus, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDisplayDate, memberAge } from '@/lib/dates';
import type { FamilyMeta } from '@/lib/family-meta';
import { formatFamilyName, namedRelationshipLabel } from '@/lib/i18n';
import { canRequestProfileChange, canSuggest } from '@/lib/member-access';
import { relationSentences, relationTitle } from '@/lib/relation-words';
import { educationYears, sortEducation, whatsappNumber } from '@/lib/profile-fields';
import { summary, type Person, type Role, type Summary } from '@/lib/types';
import AuditLog from '../AuditLog';
import type { QuickAdd } from '../MemberEditor';
import { usePreferences } from '../Preferences';
import ProfileRequests from '../ProfileRequests';
import { api, Avatar, Loading, ProfileDialog } from '../shared';
import ToastMessage from './ToastMessage';
import type { Profile, Toast } from './types';

/** "Tambah anak" under a "Tambah keluarga" heading only needs to say "Anak". */
const withoutVerb = (label: string) => {
  const rest = label.replace(/^\S+ /, '');
  return rest.charAt(0).toUpperCase() + rest.slice(1);
};

const callName = (person: Pick<Summary, 'name' | 'nickname'>) =>
  person.nickname || person.name.split(' ')[0];

export default function ProfilePanel({
  id,
  reference,
  revision,
  meta,
  role,
  ownPersonId,
  memberIds,
  toast,
  error,
  onToastClose,
  onClose,
  onSelect,
  onShowInTree,
  onShowRelation,
  onUseReference,
  onEdit,
  onSuggest,
  onQuickAdd,
  onLink,
  onCreateAccount,
  onArchive,
}: {
  id: string;
  reference: Summary | null;
  revision: number;
  meta: FamilyMeta | null;
  role: Role;
  ownPersonId?: string;
  memberIds?: string[] | null;
  toast: Toast | null;
  error: string;
  onToastClose: () => void;
  onClose: () => void;
  onSelect: (id: string) => void;
  onShowInTree: (person: Summary) => void;
  onShowRelation: (person: Summary) => void;
  onUseReference: (person: Summary) => void;
  onEdit: (person: Person) => void;
  onSuggest: (person: Person, contactsHidden: boolean) => void;
  onQuickAdd: (add: QuickAdd) => void;
  onLink: (person: Person) => void;
  onCreateAccount: (person: Person) => void;
  onArchive: (person: Person) => void;
}) {
  const { t, locale } = usePreferences();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loadError, setLoadError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setProfile(null);
    setLoadError('');
    api<Profile>(
      `/api/keluarga?jenis=profil&id=${encodeURIComponent(id)}&dari=${encodeURIComponent(reference?.id || '')}`,
      { signal: controller.signal },
    )
      .then((result) => {
        if (!controller.signal.aborted) setProfile(result);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setLoadError(e.message);
      });
    return () => controller.abort();
  }, [id, reference?.id, revision, retry]);
  const person = profile?.person;
  const relation =
    profile &&
    person &&
    reference &&
    namedRelationshipLabel(profile.relation.label) &&
    (profile.relation.path.length
      ? relationTitle(
          { ...profile.relation, gender: person.gender },
          reference.id === ownPersonId ? null : callName(reference),
          locale,
        )
      : { title: t(profile.relation.label), detail: '' });
  const writable = !!meta?.writable;
  const isReference = id === reference?.id;
  const own = canRequestProfileChange({ role, personId: ownPersonId, memberIds }, id);
  return (
    <ProfileDialog onClose={onClose}>
      <Button
        variant="bare"
        className="profile-scrim"
        tabIndex={-1}
        aria-label={t('Tutup profil melalui latar')}
        onClick={onClose}
      />
      <aside className="profile-panel" aria-label={t('Profil anggota')}>
        <header>
          <Button
            size="icon"
            variant="ghost"

            aria-label={t('Tutup profil')}
            onClick={onClose}
          >
            <X size={23} />
          </Button>
        </header>
        {toast && (
          <ToastMessage className="profile-feedback" toast={toast} onClose={onToastClose} />
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {loadError ? (
          <div className="error" role="alert">
            {loadError}
            <Button
              size="text"
              variant="link"

              onClick={() => setRetry((value) => value + 1)}
            >
              {t('Coba lagi')}
            </Button>
          </div>
        ) : !profile || !person ? (
          <Loading text={t('Memuat profil…')} />
        ) : (
          <>
            <ProfileHero person={person} />
            <Branches person={person} branches={meta?.branches || []} />
            {isReference ? (
              <p className="reference-note">
                {t(
                  id === ownPersonId
                    ? 'Silsilah sedang dilihat dari sisi Anda.'
                    : `Silsilah sedang dilihat dari ${callName(person)}.`,
                )}
              </p>
            ) : (
              reference && (
                <div className="generation-box">
                  {relation ? (
                    <>
                      <strong>{relation.title}</strong>
                      {relation.detail && <span>{relation.detail}</span>}
                    </>
                  ) : (
                    <p>
                      {relationSentences(
                        profile.relation.hops,
                        reference,
                        ownPersonId,
                        locale,
                      ).join(' ')}
                    </p>
                  )}
                  {profile.relation.incomplete && (
                    <small>{t('Data hubungan belum lengkap.')}</small>
                  )}
                  {profile.relation.path.length > 0 && (
                    <Button
                      size="text"
                      variant="link"
                      onClick={() => onShowRelation(summary(person))}
                    >
                      {t('Lihat hubungannya')}
                    </Button>
                  )}
                </div>
              )
            )}
            <div className="action-grid">
              <Button onClick={() => onShowInTree(summary(person))}>
                <Network size={17} />
                {t('Tampilkan di silsilah')}
              </Button>
              {!isReference && (
                <Button
                  variant="outline"

                  onClick={() => onUseReference(summary(person))}
                >
                  <Focus size={17} />
                  {t(id === ownPersonId ? 'Lihat dari saya' : `Lihat dari ${callName(person)}`)}
                </Button>
              )}
              {writable && role === 'admin' && (
                <>
                  <Button variant="outline" onClick={() => onEdit(person)}>
                    <Pencil size={16} />
                    {t('Edit profil')}
                  </Button>
                  <Button variant="outline" onClick={() => onLink(person)}>
                    <Link2 size={16} />
                    {t('Edit hubungan')}
                  </Button>
                </>
              )}
              {writable && own && (
                <Button variant="outline" onClick={() => onEdit(person)}>
                  <Pencil size={16} />
                  {t('Ajukan perubahan profil')}
                </Button>
              )}
              {writable && !own && canSuggest({ role, memberIds }) && (
                <Button
                  variant="outline"
                  onClick={() => onSuggest(person, !!profile.contactsHidden)}
                >
                  <Pencil size={16} />
                  {t('Ada yang salah?')}
                </Button>
              )}
            </div>
            <ProfileDetails person={person} contactsHidden={profile.contactsHidden} />
            <Relatives profile={profile} onSelect={onSelect} />
            {writable && (
              <section className="add-family">
                {role === 'admin' ? (
                  <>
                    <h3 id="add-family">{t('Tambah keluarga')}</h3>
                    <div className="action-grid" role="group" aria-labelledby="add-family">
                      {(
                        [
                          ['parent', 'Tambah orang tua'],
                          ['partner', 'Tambah pasangan'],
                          ['sibling', 'Tambah saudara'],
                          ['child', 'Tambah anak'],
                        ] as const
                      ).map(([as, label]) => (
                        <Button
                          key={as}
                          variant="outline"
                          aria-label={t(label)}
                          onClick={() => {
                            const partners = profile.partners.filter((p) => !p.former);
                            onQuickAdd({
                              as,
                              of: summary(person),
                              coParent:
                                as === 'child' && partners.length === 1
                                  ? partners[0].person
                                  : undefined,
                            });
                          }}
                        >
                          <Plus size={16} />
                          {withoutVerb(t(label))}
                        </Button>
                      ))}
                    </div>
                  </>
                ) : (
                  <Button asChild variant="outline" className="w-full">
                    <a href={`/usulan?kerabat=${encodeURIComponent(person.id)}`}>
                      <UserPlus size={16} />
                      {t('Ajukan anggota baru')}
                    </a>
                  </Button>
                )}
              </section>
            )}
            {role === 'family' && writable && (
              <section className="family-profile-requests">
                <ProfileRequests
                  admin={false}
                  quiet={!own}
                  revision={meta?.revision}
                  personId={person.id}
                />
              </section>
            )}
            {role === 'admin' && (
              <details className="profile-history">
                <summary>{t('Riwayat perubahan')}</summary>
                <ProfileHistory person={person.id} revision={meta?.revision} />
              </details>
            )}
            {role === 'admin' && writable && (
              <div className="admin-profile-actions">
                {!person.deceased && (
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => onCreateAccount(person)}
                  >
                    <UserPlus size={16} />
                    {t('Buat akun')}
                  </Button>
                )}
                {/* Rare and disruptive, so it stands apart from everything else. */}
                <Button
                  variant="link"
                  className="archive-button text-destructive"
                  onClick={() => onArchive(person)}
                >
                  <Archive size={16} />
                  {t('Arsipkan anggota')}
                </Button>
              </div>
            )}
          </>
        )}
      </aside>
    </ProfileDialog>
  );
}
function ProfileHero({ person }: { person: Person }) {
  const { t } = usePreferences();
  const nicknames = [...new Set([person.nickname, ...(person.nicknames || [])])].filter(Boolean);
  return (
    <div className="profile-hero">
      <Avatar person={summary(person)} size="large" />
      <h2>{person.name}</h2>
      {!!nicknames.length && (
        <p>
          {t('Nama panggilan:')} {nicknames.join(', ')}
        </p>
      )}
    </div>
  );
}
function Branches({ person, branches }: { person: Person; branches: FamilyMeta['branches'] }) {
  const { t, locale } = usePreferences();
  const own = branches.filter((branch) => person.branchIds?.includes(branch.id));
  if (!own.length) return null;
  return (
    <section className="profile-branches">
      <h3>{t('Cabang keluarga')}</h3>
      <div>
        {own.map((branch) => (
          <Badge variant="secondary" key={branch.id}>
            {formatFamilyName(branch.name, locale)}
          </Badge>
        ))}
      </div>
    </section>
  );
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  if (!children) return null;
  return (
    <section className="profile-field">
      <span>{label}</span>
      <div>{children}</div>
    </section>
  );
}
function Tags({ values }: { values: string[] }) {
  return (
    <div className="tags">
      {values.map((value) => (
        <span key={value}>{value}</span>
      ))}
    </div>
  );
}
function ProfileDetails({ person, contactsHidden }: { person: Person; contactsHidden?: boolean }) {
  const { t, locale } = usePreferences();
  const age = memberAge(person.dob, person.deceased, person.dod);
  const about = (date: string, approx?: boolean) => (date && approx ? t(`Sekitar ${date}`) : date);
  const links = (person.socialLinks || []).filter((link) => /^https?:\/\//i.test(link.url));
  const contact = person.email || person.phone || links.length;
  return (
    <div className="profile-details">
      <Field label={t(person.deceased ? 'Usia saat meninggal' : 'Usia')}>
        {age &&
          about(
            t(`${age.min === age.max ? age.min : `${age.min}–${age.max}`} tahun`),
            person.dobApprox || person.dodApprox,
          )}
      </Field>
      <Field label={t('Tanggal lahir')}>
        {about(formatDisplayDate(person.dob, locale), person.dobApprox)}
      </Field>
      <Field label={t('Tempat lahir')}>{person.birthplace}</Field>
      <Field label={t('Urutan kelahiran')}>
        {person.birthOrder && t(`Anak ke-${person.birthOrder}`)}
      </Field>
      {person.deceased && (
        <Field label={t('Tanggal meninggal')}>
          {about(formatDisplayDate(person.dod || '', locale), person.dodApprox) ||
            t('Belum dicatat')}
        </Field>
      )}
      {person.deceased && <Field label={t('Dimakamkan di')}>{person.burialPlace}</Field>}
      <Field label={t('Jenis kelamin')}>
        {person.gender !== 'unknown' && t(person.gender === 'male' ? 'Laki-laki' : 'Perempuan')}
      </Field>
      <Field label={t(person.deceased ? 'Domisili terakhir' : 'Domisili saat ini')}>
        {person.residence}
      </Field>
      <Field label={t('Pekerjaan')}>{person.occupation}</Field>
      <Field label={t('Kontak')}>
        {contact ? (
          <div className="contact-details">
            {person.email && (
              <p>
                <a href={`mailto:${person.email}`}>{person.email}</a>
              </p>
            )}
            {person.phone && (
              <p>
                <a href={`tel:${person.phone.replace(/[^+0-9]/g, '')}`}>{person.phone}</a>
                {' · '}
                <a
                  href={`https://wa.me/${whatsappNumber(person.phone)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  WhatsApp
                </a>
              </p>
            )}
            {links.map((link, i) => (
              <p key={i}>
                <a href={link.url} target="_blank" rel="noopener noreferrer">
                  {link.label}
                </a>
              </p>
            ))}
          </div>
        ) : contactsHidden ? (
          <span className="muted">
            {t(
              person.contactsPrivate
                ? 'Kontak disembunyikan oleh anggota ini.'
                : 'Kontak dan sekolah anak hanya terlihat oleh orang tua, wali, dan pengelola.',
            )}
          </span>
        ) : null}
      </Field>
      <Field label={t('Riwayat pendidikan')}>
        {!!person.education.length &&
          sortEducation(person.education).map((entry, i) => (
            <p key={i}>
              <strong>{entry.institution || t('Institusi belum dicatat')}</strong>
              <small>
                {[entry.level, entry.qualification, educationYears(entry)]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </p>
          ))}
      </Field>
      <Field label={t('Keahlian')}>
        {!!person.expertise.length && <Tags values={person.expertise} />}
      </Field>
      <Field label={t('Minat')}>
        {!!person.interests.length && <Tags values={person.interests} />}
      </Field>
      {person.biography && (
        <section className="biography">
          <h3>{t('Biografi')}</h3>
          <p>{person.biography}</p>
        </section>
      )}
    </div>
  );
}
function Relatives({ profile, onSelect }: { profile: Profile; onSelect: (id: string) => void }) {
  const { t, locale } = usePreferences();
  const linkTypes: Record<string, string> = {
    adoptive: ' · Adopsi',
    guardian: ' · Perwalian',
    unspecified: ' · Jenis belum dicatat',
  };
  const relatives = [
    ...profile.links.map((link) => ({
      id: link.id,
      person: link.person,
      label:
        t(link.parent === profile.person.id ? 'Anak' : 'Orang tua') + t(linkTypes[link.type] || ''),
    })),
    ...profile.partners.map((link) => ({
      id: link.id,
      person: link.person,
      label:
        t(link.former ? 'Mantan pasangan' : 'Pasangan') +
        (link.married ? ` · ${t(`menikah ${formatDisplayDate(link.married, locale)}`)}` : ''),
    })),
  ];
  return (
    <section className="relatives">
      <h3>{t('Keluarga dekat')}</h3>
      {!relatives.length && <p>{t('Hubungan belum dicatat.')}</p>}
      {relatives.map((item) => (
        <Button variant="bare" key={item.id} onClick={() => onSelect(item.person.id)}>
          <Avatar person={item.person} size="small" />
          <span>
            <strong>{item.person.name}</strong>
            <small>{item.label}</small>
          </span>
        </Button>
      ))}
    </section>
  );
}
/** Loads only once the collapsed section is opened. */
function ProfileHistory({ person, revision }: { person: string; revision?: number }) {
  const [open, setOpen] = useState(false);
  const marker = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const details = marker.current?.closest('details');
    if (!details) return;
    const toggle = () => setOpen(details.open);
    details.addEventListener('toggle', toggle);
    return () => details.removeEventListener('toggle', toggle);
  }, []);
  return (
    <div ref={marker}>{open && <AuditLog person={person} revision={revision} pageSize={10} />}</div>
  );
}
