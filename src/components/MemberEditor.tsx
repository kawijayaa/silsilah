'use client';
import { Avatar as PhotoAvatar, AvatarImage, AvatarFallback } from './ui/avatar';
import { useEffect, useRef, useState } from 'react';
import { photoSource } from '@/lib/photo-reference';
import type { Education, Person, Summary } from '@/lib/types';
import { Button, buttonVariants } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { ImagePlus, Plus, Trash2 } from 'lucide-react';
import { educationLevels, sortEducation } from '@/lib/profile-fields';
import { beginActivity } from './activity';
import DateField from './DateField';
import ImageCropper from './ImageCropper';
import { usePreferences } from './Preferences';
import { confirmDiscard, useProgress } from './progress';
import { withFreshIdentity } from './Reauth';
import { api, comparableName, Field, Modal, PersonChoice, soleCurrentPartner } from './shared';
export type QuickAdd = { as: 'child' | 'parent' | 'partner'; of: Summary; coParent?: Summary };
export type MemberValues = Omit<Person, 'id' | 'version' | 'archived'>;
type Relation = QuickAdd['as'];
const relationLabels = {
  child: 'Anak dari',
  parent: 'Orang tua dari',
  partner: 'Pasangan dari',
} as const;
const quickAddTitles = {
  child: 'Tambah anak untuk {0}',
  parent: 'Tambah orang tua untuk {0}',
  partner: 'Tambah pasangan untuk {0}',
} as const;
/** Fields that show their own validation message; anything else appears above the buttons. */
const shownFields = new Set([
  'name',
  'nickname',
  'nicknames',
  'dob',
  'dod',
  'birthOrder',
  'residence',
  'occupation',
  'expertise',
  'interests',
  'email',
  'phone',
  'biography',
]);
export default function MemberEditor({
  requestMode = false,
  person,
  quickAdd,
  propose,
  onClose,
  onSaved,
}: {
  requestMode?: boolean;
  person: Person | null;
  quickAdd?: QuickAdd;
  /** Propose a new relative, choosing the relationship in the form; `of` starts it filled in. */
  propose?: { of?: Summary };
  onClose: () => void;
  /** `status` is set for requests: approved when automatic approval applied them at once. */
  onSaved?: (id: string, status?: 'pending' | 'approved') => void;
}) {
  const { t } = usePreferences();
  const form = useRef<HTMLFormElement>(null);
  const [linkType, setLinkType] = useState('biological');
  const [coParent, setCoParent] = useState<Summary | null>(quickAdd?.coParent || null);
  const [as, setAs] = useState<Relation>(quickAdd?.as || 'child');
  const [of, setOf] = useState<Summary | null>(quickAdd?.of || propose?.of || null);
  /** Whether saving also joins the new member to an existing one. */
  const linking = !person && (!!quickAdd || !!propose);
  /** A child's other parent is usually the chosen parent's sole current partner. */
  const suggestCoParent = (chosen: Summary | null) => {
    if (!propose || !chosen) return;
    soleCurrentPartner(chosen.id)
      .then((partner) => partner && setCoParent((current) => current || partner))
      .catch(() => {});
  };
  useEffect(() => suggestCoParent(of), []);
  // Possible existing records for a new member; saving again confirms intent.
  const [duplicates, setDuplicates] = useState<Summary[] | null>(null);
  const duplicatesConfirmed = useRef(false);

  const [values, setValues] = useState({
      name: person?.name || '',
      nickname: person?.nickname || '',
      nicknames: person?.nicknames || (person?.nickname ? [person.nickname] : []),
      gender: person?.gender || 'unknown',
      dob: person?.dob || '',
      dod: person?.dod || '',
      birthOrder: person?.birthOrder ? String(person.birthOrder) : '',
      residence: person?.residence || '',
      email: person?.email || '',
      phone: person?.phone || '',
      socialLinks: person?.socialLinks || [],
      occupation: person?.occupation || '',
      biography: person?.biography || '',
      deceased: person?.deceased || false,
      education: sortEducation(person?.education || []),
      photo: person?.photo || '',
    }),
    [nicknameText, setNicknameText] = useState(
      (person?.nicknames || (person?.nickname ? [person.nickname] : [])).join(', '),
    ),
    [expertise, setExpertise] = useState(person?.expertise.join(', ') || ''),
    [interests, setInterests] = useState(person?.interests.join(', ') || ''),
    [busy, setBusy] = useState(false),
    [photoBusy, setPhotoBusy] = useState(false),
    [cropImage, setCropImage] = useState<HTMLCanvasElement | null>(null),
    [error, setError] = useState(''),
    [fieldError, setFieldError] = useState<{ field: string; message: string } | null>(null),
    [dirty, setDirty] = useState(false);
  useProgress(dirty);
  /** The server's complaint about `field` or anything nested in it, e.g. `education.0`. */
  const errorFor = (field: string) =>
    fieldError && `${fieldError.field}.`.startsWith(`${field}.`) ? fieldError.message : undefined;
  useEffect(() => {
    if (fieldError)
      form.current
        ?.querySelector('.field-error')
        ?.closest('.field, .education-row, .social-row')
        ?.querySelector<HTMLElement>('input, select, textarea')
        ?.focus();
  }, [fieldError]);
  const set = (key: string, value: unknown) => {
    setDirty(true);
    if (key === 'name' || key === 'dob') {
      duplicatesConfirmed.current = false;
      setDuplicates(null);
    }
    setValues((v) => ({ ...v, [key]: value }));
  };
  async function photo(file?: File) {
    if (!file) return;
    if (
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      file.size > 10 * 1024 * 1024
    ) {
      setError(t('Gunakan foto JPG, PNG, atau WebP hingga 10 MB.'));
      return;
    }
    setPhotoBusy(true);
    const finish = beginActivity();
    setError('');
    try {
      const image = await createImageBitmap(file);
      if (image.width * image.height > 20000000) {
        image.close();
        throw new Error('Image exceeds the pixel limit');
      }
      const scale = Math.min(1, 2048 / Math.max(image.width, image.height)),
        canvas = document.createElement('canvas');
      canvas.width = Math.round(image.width * scale);
      canvas.height = Math.round(image.height * scale);
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
      setCropImage(canvas);
      image.close();
    } catch {
      setError(t('Foto tidak dapat dibaca. Coba gambar lain.'));
    }
    setPhotoBusy(false);
    finish();
  }
  async function cropExistingPhoto() {
    if (!values.photo || photoBusy || busy || cropImage) return;
    setPhotoBusy(true);
    setError('');
    const finish = beginActivity();
    try {
      const response = await fetch(photoSource(values.photo));
      if (!response.ok) throw new Error('Photo unavailable');
      const blob = await response.blob();
      await photo(new File([blob], 'profile-photo', { type: blob.type }));
    } catch {
      setError(t('Foto tidak tersedia. Coba lagi.'));
    } finally {
      setPhotoBusy(false);
      finish();
    }
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setFieldError(null);
    try {
      if (linking && !of) {
        setError(t('Pilih anggota terkait.'));
        setBusy(false);
        return;
      }
      if (!person && !duplicatesConfirmed.current && values.name.trim()) {
        const year = values.dob.slice(0, 4);
        const found = await api<{ people: Summary[] }>(
          `/api/family?kind=search&q=${encodeURIComponent(values.name.trim())}`,
        );
        const matches = found.people.filter(
          (candidate) =>
            comparableName(candidate.name) === comparableName(values.name) &&
            (!year || !candidate.dob || candidate.dob.slice(0, 4) === year),
        );
        if (matches.length) {
          setDuplicates(matches);
          setBusy(false);
          return;
        }
      }
      const tags = (s: string) => [
        ...new Set(
          s
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean),
        ),
      ];
      const entered = {
        ...values,
        birthOrder: values.birthOrder ? Number(values.birthOrder) : '',
        nicknames: [...new Set([...tags(nicknameText), values.nickname].filter(Boolean))],
        expertise: tags(expertise),
        interests: tags(interests),
      };
      const send = () =>
        api<{ id: string; status?: 'pending' | 'approved' }>(
          requestMode ? '/api/profile-requests' : '/api/people',
          {
            method: 'POST',
            body: JSON.stringify({
              action: requestMode ? 'submit' : 'save',
              id: person?.id,
              ...(linking
                ? {
                    link: {
                      as,
                      of: of!.id,
                      type: as === 'partner' ? 'biological' : linkType,
                      ...(as === 'child' && coParent ? { coParent: coParent.id } : {}),
                    },
                  }
                : {}),
              person: { ...entered, version: person?.version || 0 },
            }),
          },
        );
      // Profile-change requests need a recent identity check on long-lived devices.
      const r = await (requestMode ? withFreshIdentity(send) : send());
      setDirty(false);
      onSaved?.(r.id, r.status);
    } catch (e) {
      const { message, field } = e as Error & { field?: string };
      const key = field?.replace(/^person\./, '');
      const shown =
        key && (shownFields.has(key.split('.')[0]) || /^(education|socialLinks)\.\d/.test(key));
      if (key && shown) setFieldError({ field: key, message });
      else setError((requestMode ? t('Permintaan gagal dikirim.') + ' ' : '') + message);
      setBusy(false);
    }
  }
  const education = (index: number, key: keyof Education, value: string) =>
    set(
      'education',
      values.education.map((e, i) => (i === index ? { ...e, [key]: value } : e)),
    );
  return (
    <Modal
      title={
        propose
          ? t('Ajukan anggota baru')
          : person
            ? t(requestMode ? 'Ajukan perubahan profil' : 'Edit profil anggota')
            : quickAdd
              ? t(quickAddTitles[quickAdd.as].replace('{0}', quickAdd.of.name))
              : t('Tambah anggota keluarga')
      }
      onClose={onClose}
      wide
      busy={busy || photoBusy}
    >
      <form ref={form} className="editor-form" onChange={() => setDirty(true)} onSubmit={save}>
        {propose && !person && (
          <div className="relation-fields">
            <div className="field">
              <span>{t('Hubungan')}</span>
              <NativeSelect
                aria-label={t('Hubungan')}
                value={as}
                onChange={(e) => setAs(e.target.value as Relation)}
              >
                {(Object.keys(relationLabels) as Relation[]).map((relation) => (
                  <option key={relation} value={relation}>
                    {t(relationLabels[relation])}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="field">
              <span>{t('Anggota terkait *')}</span>
              <PersonChoice
                autoFocus={!of}
                person={of}
                label={t('Anggota terkait')}
                onChange={(chosen) => {
                  setDirty(true);
                  setOf(chosen);
                  setCoParent(null);
                  suggestCoParent(chosen);
                }}
              />
            </div>
          </div>
        )}
        {linking && as === 'child' && (
          <div className="field">
            <span>{t('Orang tua kedua (opsional)')}</span>
            <PersonChoice
              person={coParent}
              label={t('Orang tua kedua')}
              onChange={(chosen) => {
                setDirty(true);
                setCoParent(chosen);
              }}
            />
          </div>
        )}
        {linking && as !== 'partner' && (
          <Field label={t('Jenis hubungan orang tua / anak')}>
            <NativeSelect
              aria-label={t('Jenis hubungan orang tua / anak')}
              value={linkType}
              onChange={(e) => setLinkType(e.target.value)}
            >
              <option value="biological">{t('Biologis')}</option>
              <option value="adoptive">{t('Adopsi')}</option>
              <option value="unspecified">{t('Belum dicatat')}</option>
            </NativeSelect>
          </Field>
        )}
        {cropImage && (
          <ImageCropper
            image={cropImage}
            onCancel={() => setCropImage(null)}
            onApply={(photo) => {
              set('photo', photo);
              setCropImage(null);
            }}
          />
        )}
        <div className="photo-editor">
          <PhotoAvatar asChild>
            <div>
              {values.photo && (
                <AvatarImage
                  alt={t('Pratinjau foto anggota')}
                  src={photoSource(values.photo)}
                  onLoadingStatusChange={(status) => {
                    if (status === 'error') setError(t('Foto tidak tersedia. Coba lagi.'));
                  }}
                />
              )}
              <AvatarFallback>
                <ImagePlus size={31} />
              </AvatarFallback>
            </div>
          </PhotoAvatar>
          <Label className={buttonVariants({ variant: 'outline' })}>
            {photoBusy ? t('Menyiapkan foto…') : t('Pilih foto')}
            <Input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={photoBusy}
              onChange={(e) => {
                photo(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </Label>
          {values.photo && (
            <Button
              variant="outline"
              type="button"
              disabled={busy || photoBusy || !!cropImage}
              onClick={cropExistingPhoto}
            >
              {photoBusy ? t('Menyiapkan foto…') : t('Potong foto')}
            </Button>
          )}
          {values.photo && (
            <Button
              size="text"
              variant="link"
              type="button"
              className="text-destructive"
              disabled={busy || photoBusy || !!cropImage}
              onClick={() => set('photo', '')}
            >
              {t('Hapus foto')}
            </Button>
          )}
        </div>
        <div className="form-grid">
          <Field label={t('Nama lengkap *')} error={errorFor('name')}>
            <Input
              required
              maxLength={120}
              value={values.name}
              onChange={(e) => set('name', e.target.value)}
              autoFocus={!propose || !!propose.of}
            />
          </Field>
          <Field
            label={t('Nama panggilan lainnya (pisahkan dengan koma)')}
            error={errorFor('nicknames')}
          >
            <Input
              maxLength={1600}
              value={nicknameText}
              onChange={(e) => {
                setDirty(true);
                setNicknameText(e.target.value);
              }}
              placeholder={t('Budi, Pak Budi')}
            />
          </Field>
          <Field label={t('Nama panggilan utama')} error={errorFor('nickname')}>
            <NativeSelect
              aria-label={t('Nama panggilan utama')}
              value={values.nickname}
              onChange={(e) => set('nickname', e.target.value)}
            >
              <option value="">{t('Tanpa nama panggilan utama')}</option>
              {[
                ...new Set(
                  [
                    ...nicknameText
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                    values.nickname,
                  ].filter(Boolean),
                ),
              ].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </NativeSelect>
          </Field>

          <DateField
            value={values.dob}
            error={errorFor('dob')}
            onChange={(value) => set('dob', value)}
          />
          <Field label={t('Anak ke- (opsional)')} error={errorFor('birthOrder')}>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={30}
              step={1}
              value={values.birthOrder}
              onChange={(e) => set('birthOrder', e.target.value)}
              aria-describedby="birth-order-help"
            />
            <small id="birth-order-help" className="muted">
              {t('Urutan di antara saudara. Berguna jika tanggal lahir tidak diketahui.')}
            </small>
          </Field>
          <Field label={t('Jenis kelamin')}>
            <NativeSelect value={values.gender} onChange={(e) => set('gender', e.target.value)}>
              <option value="unknown">{t('Belum dicatat')}</option>
              <option value="male">{t('Laki-laki')}</option>
              <option value="female">{t('Perempuan')}</option>
            </NativeSelect>
          </Field>
          <Field
            label={values.deceased ? t('Domisili terakhir') : t('Domisili saat ini')}
            error={errorFor('residence')}
          >
            <Input
              placeholder={t('Kota, provinsi, negara')}
              maxLength={300}
              value={values.residence}
              onChange={(e) => set('residence', e.target.value)}
            />
          </Field>
          <Field label={t('Pekerjaan')} error={errorFor('occupation')}>
            <Input
              maxLength={300}
              value={values.occupation}
              onChange={(e) => set('occupation', e.target.value)}
            />
          </Field>
        </div>
        <Label className="checkbox">
          <Checkbox
            checked={values.deceased}
            onCheckedChange={(value) => {
              set('deceased', value === true);
              if (value !== true) set('dod', '');
            }}
          />{' '}
          {t('Sudah meninggal dunia')}
        </Label>
        {values.deceased && (
          <DateField
            label={t('Tanggal meninggal')}
            value={values.dod}
            error={errorFor('dod')}
            onChange={(value) => set('dod', value)}
          />
        )}
        <div className="editor-section">
          <h3>{t('Riwayat pendidikan')}</h3>
          {values.education.map((e, i) => (
            <div className="education-row" key={i}>
              <Field label={t(`Institusi ${i + 1}`)}>
                <Input
                  value={e.institution}
                  maxLength={300}
                  onChange={(event) => education(i, 'institution', event.target.value)}
                />
              </Field>
              <Field label={t('Jurusan / gelar')}>
                <Input
                  value={e.qualification}
                  maxLength={300}
                  onChange={(event) => education(i, 'qualification', event.target.value)}
                />
              </Field>
              <Field label={t('Jenjang pendidikan')}>
                <NativeSelect
                  aria-label={t('Jenjang pendidikan')}
                  value={e.level || ''}
                  onChange={(event) => education(i, 'level', event.target.value)}
                >
                  <option value="">{t('Pilih jenjang')}</option>
                  {educationLevels.map((level) => (
                    <option key={level} value={level}>
                      {t(level)}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label={t('Tahun mulai')}>
                <Input
                  type="number"
                  min="1"
                  max="9999"
                  value={e.startYear || ''}
                  onChange={(event) => education(i, 'startYear', event.target.value)}
                />
              </Field>
              <Field label={t('Tahun akhir')}>
                <Input
                  type="number"
                  min={e.startYear || 1}
                  max="9999"
                  value={e.endYear || ''}
                  onChange={(event) => education(i, 'endYear', event.target.value)}
                />
              </Field>
              <Button
                size="icon"
                variant="ghost"
                type="button"
                className="text-destructive"
                aria-label={t(`Hapus pendidikan ${i + 1}`)}
                onClick={() =>
                  set(
                    'education',
                    values.education.filter((_, j) => j !== i),
                  )
                }
              >
                <Trash2 size={18} />
              </Button>
              {errorFor(`education.${i}`) && (
                <small className="field-error" role="alert">
                  {errorFor(`education.${i}`)}
                </small>
              )}
            </div>
          ))}
          <Button
            variant="outline"
            type="button"

            disabled={values.education.length >= 15}
            onClick={() =>
              set('education', [
                ...values.education,
                {
                  institution: '',
                  qualification: '',
                  years: '',
                  level: '',
                  startYear: '',
                  endYear: '',
                },
              ])
            }
          >
            <Plus size={16} />
            {t('Tambah pendidikan')}
          </Button>
        </div>
        <div className="form-grid">
          <Field label={t('Keahlian (pisahkan dengan koma)')} error={errorFor('expertise')}>
            <Input
              value={expertise}
              onChange={(e) => {
                setDirty(true);
                setExpertise(e.target.value);
              }}
              placeholder={t('Mengajar, arsitektur, memasak')}
            />
          </Field>
          <Field label={t('Minat (pisahkan dengan koma)')} error={errorFor('interests')}>
            <Input
              value={interests}
              onChange={(e) => {
                setDirty(true);
                setInterests(e.target.value);
              }}
              placeholder={t('Musik, membaca, berkebun')}
            />
          </Field>
        </div>
        <div className="form-grid">
          <Field label={t('Email')} error={errorFor('email')}>
            <Input
              type="email"
              maxLength={254}
              value={values.email}
              onChange={(e) => set('email', e.target.value)}
            />
          </Field>
          <Field label={t('Telepon / WhatsApp')} error={errorFor('phone')}>
            <Input
              type="tel"
              placeholder="+62…"
              maxLength={40}
              value={values.phone}
              onChange={(e) => set('phone', e.target.value)}
            />
          </Field>
        </div>
        <section className="editor-section">
          <h3>{t('Media sosial')}</h3>
          {values.socialLinks.map((social, i) => (
            <div className="social-row" key={i}>
              <Field label={t('Platform')}>
                <Input
                  value={social.label}
                  maxLength={60}
                  required
                  onChange={(e) =>
                    set(
                      'socialLinks',
                      values.socialLinks.map((s, j) =>
                        j === i ? { ...s, label: e.target.value } : s,
                      ),
                    )
                  }
                />
              </Field>
              <Field label={t('Tautan')}>
                <Input
                  type="url"
                  required
                  placeholder="https://"
                  maxLength={500}
                  value={social.url}
                  onChange={(e) =>
                    set(
                      'socialLinks',
                      values.socialLinks.map((s, j) =>
                        j === i ? { ...s, url: e.target.value } : s,
                      ),
                    )
                  }
                />
              </Field>
              <Button
                size="icon"
                variant="ghost"
                type="button"
                className="text-destructive"
                aria-label={t('Hapus tautan')}
                onClick={() =>
                  set(
                    'socialLinks',
                    values.socialLinks.filter((_, j) => j !== i),
                  )
                }
              >
                <Trash2 size={18} />
              </Button>
              {errorFor(`socialLinks.${i}`) && (
                <small className="field-error" role="alert">
                  {errorFor(`socialLinks.${i}`)}
                </small>
              )}
            </div>
          ))}
          <Button
            variant="outline"
            type="button"

            disabled={values.socialLinks.length >= 10}
            onClick={() => set('socialLinks', [...values.socialLinks, { label: '', url: '' }])}
          >
            {t('Tambah media sosial')}
          </Button>
        </section>
        <Field label={t('Cerita singkat')} error={errorFor('biography')}>
          <Textarea
            rows={3}
            maxLength={3000}
            value={values.biography}
            onChange={(e) => set('biography', e.target.value)}
          />
        </Field>
        <div className="form-actions">
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {duplicates && (
            <div className="duplicate-warning" role="alert">
              <strong>{t('Mungkin sudah tercatat:')}</strong>
              <ul>
                {duplicates.map((candidate) => (
                  <li key={candidate.id}>
                    {candidate.name}
                    {candidate.dob ? ` (${candidate.dob.slice(0, 4)})` : ''}
                    {candidate.residence ? ` · ${candidate.residence}` : ''}
                  </li>
                ))}
              </ul>
              <Button
                type="button"
                variant="outline"

                disabled={busy}
                onClick={() => {
                  duplicatesConfirmed.current = true;
                  setDuplicates(null);
                  form.current?.requestSubmit();
                }}
              >
                {t('Tetap simpan')}
              </Button>
            </div>
          )}
          <Button
            variant="outline"
            type="button"

            onClick={async () => {
              if (await confirmDiscard()) onClose();
            }}
          >
            {t('Batal')}
          </Button>
          <Button
            type="submit"

            aria-busy={busy || photoBusy}
            disabled={busy || photoBusy || !!cropImage}
          >
            {busy ? t('Menyimpan…') : requestMode ? t('Kirim permintaan') : t('Simpan profil')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
