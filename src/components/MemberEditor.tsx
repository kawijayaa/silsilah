'use client';
import { genderWord } from '@/lib/addresses';
import { Avatar as PhotoAvatar, AvatarImage, AvatarFallback } from './ui/avatar';
import { useEffect, useRef, useState } from 'react';
import { photoSource } from '@/lib/photo-reference';
import type { Education, Gender, Person, Summary } from '@/lib/types';
import { Button, buttonVariants } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { ImagePlus, Plus, Trash2 } from 'lucide-react';
import { educationLevels, sortEducation } from '@/lib/profile-fields';
import { beginActivity } from './activity';
import DateField, { dateIsValid } from './DateField';
import ImageCropper from './ImageCropper';
import { usePreferences } from './Preferences';
import { confirmDiscard, useProgress } from './progress';
import { withFreshIdentity } from './Reauth';
import { api, Avatar, Field, Modal, PersonChoice, soleCurrentPartner } from './shared';
export type QuickAdd = {
  as: 'child' | 'parent' | 'partner' | 'sibling';
  of: Summary;
  coParent?: Summary;
};
type Match = { person: Summary; parents: string[]; partners: string[] };
export type MemberValues = Omit<Person, 'id' | 'version' | 'archived'>;
type Relation = QuickAdd['as'];
const relationLabels = {
  child: 'Anak dari',
  parent: 'Orang tua dari',
  partner: 'Pasangan dari',
  sibling: 'Saudara dari',
} as const;
/** One question that settles both who they are to the relative and their gender. */
const genderLabels = {
  child: ['Anak laki-laki', 'Anak perempuan'],
  parent: ['Ayah', 'Ibu'],
  partner: ['Suami', 'Istri'],
  sibling: ['Saudara laki-laki', 'Saudara perempuan'],
  none: ['Laki-laki', 'Perempuan'],
} as const;
const quickAddTitles = {
  child: 'Tambah anak untuk {0}',
  parent: 'Tambah orang tua untuk {0}',
  partner: 'Tambah pasangan untuk {0}',
  sibling: 'Tambah saudara untuk {0}',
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
  'birthplace',
  'burialPlace',
]);
const blank = (person?: Person | null) => ({
  name: person?.name || '',
  nickname: person?.nickname || '',
  nicknames: person?.nicknames || (person?.nickname ? [person.nickname] : []),
  gender: (person?.gender || '') as Gender | '',
  dob: person?.dob || '',
  dobApprox: person?.dobApprox || false,
  dod: person?.dod || '',
  dodApprox: person?.dodApprox || false,
  birthplace: person?.birthplace || '',
  burialPlace: person?.burialPlace || '',
  contactsPrivate: person?.contactsPrivate || false,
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
});
const nicknamesOf = (person?: Person | null) =>
  (person?.nicknames || (person?.nickname ? [person.nickname] : [])).join(', ');
export default function MemberEditor({
  requestMode = false,
  person,
  quickAdd,
  propose,
  suggest = false,
  contactsHidden = false,
  review,
  onClose,
  onSaved,
  onAdded,
  onExisting,
}: {
  requestMode?: boolean;
  person: Person | null;
  quickAdd?: QuickAdd;
  /** Propose a new relative, choosing the relationship in the form; `of` starts it filled in. */
  propose?: { of?: Summary };
  /** Correcting someone else's record: contact details are left to them. */
  suggest?: boolean;
  /** Details withheld from this account, so the form must not present them as empty. */
  contactsHidden?: boolean;
  /** Approving this request with the values as corrected here. */
  review?: string;
  onClose: () => void;
  /** One of several was added; the form stays open for the next. */
  onAdded?: () => void;
  /** The person turned out to be recorded already, with nothing to link them to. */
  onExisting?: (id: string) => void;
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
  /** A sibling's recorded parents, or the parent a second one would join. */
  const [parents, setParents] = useState<Summary[] | null>(null);
  const [sharedParents, setSharedParents] = useState<string[]>([]);
  const [couple, setCouple] = useState(true);
  const [married, setMarried] = useState('');
  const marriedInput = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState('');
  const [joining, setJoining] = useState<Match | null>(null);
  const [more, setMore] = useState(!!person && !suggest);
  const [round, setRound] = useState(0);
  const [added, setAdded] = useState('');
  const again = useRef(false);
  /** The sender's own proposals still waiting, so a new wife can be given children at once. */
  const [waiting, setWaiting] = useState<Summary[]>([]);
  useEffect(() => {
    if (!propose) return;
    api<{ requests: { personId: string; personName: string; status: string; link?: object }[] }>(
      '/api/permintaan?ringkas=1',
      { silent: true },
    )
      .then(({ requests }) =>
        setWaiting(
          requests
            .filter((request) => request.link && request.status === 'pending')
            .map(
              (request) =>
                ({ id: request.personId, name: request.personName, nickname: '' }) as Summary,
            ),
        ),
      )
      .catch(() => {});
  }, [round]);
  useEffect(() => {
    setParents(null);
    if (!linking || !of || (as !== 'sibling' && as !== 'parent')) return;
    let stale = false;
    api<{ links: { child: string; type: string; person: Summary }[] }>(
      `/api/keluarga?jenis=profil&id=${encodeURIComponent(of.id)}`,
    )
      .then(({ links }) => {
        if (stale) return;
        const recorded = links.filter((link) => link.child === of.id && link.type !== 'guardian');
        const birth = recorded.filter((link) => link.type === 'biological');
        const people = (birth.length ? birth : recorded).map((link) => link.person);
        setParents(people);
        setSharedParents(people.slice(0, 2).map((parent) => parent.id));
      })
      .catch(() => {
        if (!stale) setParents([]);
      });
    return () => {
      stale = true;
    };
  }, [as, of?.id, round]);
  const firstParent = as === 'parent' && parents?.length === 1 ? parents[0] : null;
  /** A child's other parent is usually the chosen parent's sole current partner. */
  const suggestCoParent = (chosen: Summary | null) => {
    if (!propose || !chosen) return;
    soleCurrentPartner(chosen.id)
      .then((partner) => partner && setCoParent((current) => current || partner))
      .catch(() => {});
  };
  useEffect(() => suggestCoParent(of), []);
  // Possible existing records for a new member, looked up while the name is typed.
  const [matches, setMatches] = useState<Match[]>([]);
  const [blocked, setBlocked] = useState(false);
  const newPerson = useRef(false);

  const [values, setValues] = useState(() => blank(person)),
    [nicknameText, setNicknameText] = useState(nicknamesOf(person)),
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
      newPerson.current = false;
      setBlocked(false);
    }
    setValues((v) => ({ ...v, [key]: value }));
  };
  const findMatches = async (signal?: AbortSignal) => {
    const query = new URLSearchParams({
      jenis: 'mirip',
      kata: values.name.trim(),
      lahir: values.dob,
      perkiraan: values.dobApprox ? '1' : '',
      kelamin: genderWord(values.gender),
    });
    for (const known of [of, coParent, ...(parents || [])])
      if (known) query.append('kecuali', known.id);
    return (await api<{ matches: Match[] }>(`/api/keluarga?${query}`, { signal, silent: true }))
      .matches;
  };
  useEffect(() => {
    if (person || newPerson.current) return;
    if (values.name.trim().length < 3) {
      setMatches([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      findMatches(controller.signal)
        .then((found) => {
          if (!controller.signal.aborted && !newPerson.current) setMatches(found);
        })
        .catch(() => {});
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [values.name, values.dob, values.dobApprox, values.gender, of?.id]);
  /** How the member joins the tree; a sibling is a child of the same parents. */
  function link() {
    if (!of) throw new Error(t('Pilih anggota terkait.'));
    if (as === 'sibling') {
      if (!sharedParents.length)
        throw new Error(
          t(
            parents?.length
              ? 'Pilih setidaknya satu orang tua yang sama.'
              : 'Orang tuanya belum dicatat. Tambahkan orang tuanya terlebih dahulu.',
          ),
        );
      return { as: 'child', of: sharedParents[0], coParent: sharedParents[1], type: linkType };
    }
    return {
      as,
      of: of.id,
      type: as === 'partner' ? 'biological' : linkType,
      ...(as === 'child' && coParent ? { coParent: coParent.id } : {}),
      ...(firstParent && couple ? { partner: firstParent.id } : {}),
      ...(as === 'partner' && married ? { married } : {}),
    };
  }
  const post = <T,>(url: string, body: unknown) =>
    api<T>(url, { method: 'POST', body: JSON.stringify(body) });
  /** The person is recorded already: only the relationship is added. */
  async function join() {
    if (!joining) return;
    setBusy(true);
    setError('');
    try {
      const joined = { id: joining.person.id, link: link() };
      const r = requestMode
        ? await withFreshIdentity(() =>
            post<{ id: string; status: 'pending' }>('/api/permintaan', {
              action: 'submit',
              ...joined,
              note,
            }),
          )
        : await post<{ id: string; status?: undefined }>('/api/anggota', {
            action: 'connect',
            ...joined,
          });
      setDirty(false);
      onSaved?.(r.id, r.status);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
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
      const joinAs = linking ? link() : undefined;
      if (!person && !newPerson.current && values.name.trim()) {
        const found = await findMatches();
        if (found.length) {
          setMatches(found);
          setBlocked(true);
          setBusy(false);
          again.current = false;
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
        nicknames: tags(nicknameText),
        // The first one written is the one used, unless another was chosen.
        nickname: tags(nicknameText).includes(values.nickname)
          ? values.nickname
          : tags(nicknameText)[0] || '',
        expertise: tags(expertise),
        interests: tags(interests),
      };
      const send = () =>
        post<{ id: string; status?: 'pending' | 'approved' }>(
          requestMode || review ? '/api/permintaan' : '/api/anggota',
          {
            action: review ? 'approve' : requestMode ? 'submit' : 'save',
            id: review || person?.id,
            ...(joinAs ? { link: joinAs } : {}),
            ...(suggest ? { note } : {}),
            person: { ...entered, version: person?.version || 0 },
          },
        );
      // Profile-change requests need a recent identity check on long-lived devices.
      const r = await (requestMode ? withFreshIdentity(send) : send());
      if (again.current) {
        again.current = false;
        setAdded(
          t(
            r.status === 'pending'
              ? `Permintaan untuk ${values.name.trim()} dikirim.`
              : `${values.name.trim()} ditambahkan.`,
          ),
        );
        setValues(blank());
        setNicknameText('');
        setExpertise('');
        setInterests('');
        setMarried('');
        setMatches([]);
        newPerson.current = false;
        setMore(false);
        setRound((value) => value + 1);
        setDirty(false);
        setBusy(false);
        onAdded?.();
        return;
      }
      setDirty(false);
      onSaved?.(r.id, r.status);
    } catch (e) {
      again.current = false;
      const { message, field } = e as Error & { field?: string };
      const key = field?.replace(/^person\./, '');
      const shown =
        key && (shownFields.has(key.split('.')[0]) || /^(education|socialLinks)\.\d/.test(key));
      if (key && shown) {
        if (!['name', 'dob', 'dod', 'nickname', 'nicknames'].includes(key)) setMore(true);
        setFieldError({ field: key, message });
      } else setError((requestMode ? t('Permintaan gagal dikirim.') + ' ' : '') + message);
      setBusy(false);
    }
  }
  const education = (index: number, key: keyof Education, value: string) =>
    set(
      'education',
      values.education.map((e, i) => (i === index ? { ...e, [key]: value } : e)),
    );
  const chooseRelative = (chosen: Summary | null) => {
    setDirty(true);
    setOf(chosen);
    setCoParent(null);
    suggestCoParent(chosen);
  };
  const waitingChoices = (choose: (person: Summary) => void) => {
    const others = waiting.filter((item) => item.id !== of?.id);
    return (
      !!others.length && (
        <div className="waiting-choices">
          <small>{t('Yang baru Anda ajukan:')}</small>
          {others.map((item) => (
            <Button key={item.id} type="button" variant="outline" onClick={() => choose(item)}>
              {item.name}
            </Button>
          ))}
        </div>
      )
    );
  };
  const matchList = (saving: boolean) => (
    <div className="duplicate-warning" role={saving ? 'alert' : 'status'}>
      <strong>{t('Mungkin sudah tercatat:')}</strong>
      <ul>
        {matches.map((match) => (
          <li key={match.person.id}>
            <Avatar person={match.person} size="small" />
            <span>
              <strong>{match.person.name}</strong>
              <small>
                {[
                  match.person.dob.slice(0, 4),
                  match.parents.length
                    ? t(`Anak dari ${match.parents.join(' & ')}`)
                    : match.partners.length && t(`Pasangan dari ${match.partners.join(' & ')}`),
                  match.person.residence,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </span>
            {(linking || onExisting) && (
              <Button
                type="button"
                variant="outline"
                aria-label={`${t('Ini orangnya')}: ${match.person.name}`}
                onClick={() => {
                  if (linking) {
                    setError('');
                    if (dateIsValid(marriedInput)) setJoining(match);
                  } else {
                    setDirty(false);
                    onExisting?.(match.person.id);
                  }
                }}
              >
                {t('Ini orangnya')}
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Button
        type="button"
        variant={saving ? 'outline' : 'link'}
        disabled={busy}
        onClick={() => {
          newPerson.current = true;
          setMatches([]);
          setBlocked(false);
          if (saving) form.current?.requestSubmit();
        }}
      >
        {t(saving ? 'Tetap simpan' : 'Bukan, ini orang lain')}
      </Button>
    </div>
  );
  const noteField = (
    <Field label={t('Dari mana Anda tahu? (opsional)')}>
      <Textarea
        rows={2}
        maxLength={500}
        value={note}
        placeholder={t('Misalnya: dari akta kelahiran, atau cerita Ibu')}
        onChange={(e) => setNote(e.target.value)}
      />
    </Field>
  );
  const photoEditor = (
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
  );
  if (joining && of)
    return (
      <Modal title={t('Hubungkan anggota yang sudah tercatat')} onClose={onClose} busy={busy}>
        <div className="editor-form">
          <p>
            <strong>{joining.person.name}</strong>{' '}
            {t(`akan dicatat sebagai ${relationLabels[as].toLowerCase()} ${of.name}`)}.
          </p>
          <p className="muted">
            {t('Profilnya tidak berubah; hanya hubungannya yang ditambahkan.')}
          </p>
          {requestMode && noteField}
          <div className="form-actions">
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setError('');
                setJoining(null);
              }}
            >
              {t('Kembali')}
            </Button>
            <Button type="button" aria-busy={busy} disabled={busy} onClick={join}>
              {t(requestMode ? 'Kirim permintaan' : 'Simpan hubungan')}
            </Button>
          </div>
        </div>
      </Modal>
    );
  return (
    <Modal
      title={
        review
          ? t('Perbaiki sebelum menyetujui')
          : suggest && person
            ? t(`Usulkan perbaikan untuk ${person.name}`)
            : propose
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
      <form
        key={round}
        ref={form}
        className="editor-form"
        onChange={() => setDirty(true)}
        onSubmit={save}
        // A field that needs fixing must be visible before the browser can point at it.
        onInvalidCapture={() => {
          again.current = false;
          setMore(true);
        }}
      >
        {added && (
          <p className="success" role="status">
            {added} {t('Isi anggota berikutnya.')}
          </p>
        )}
        {suggest && (
          <p className="muted">
            {t('Ubah yang keliru atau kurang. Pengelola memeriksanya sebelum diterapkan.')}
          </p>
        )}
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
                onChange={chooseRelative}
              />
              {!of && waitingChoices(chooseRelative)}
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
            {!coParent && waitingChoices(setCoParent)}
          </div>
        )}
        {linking && as === 'sibling' && of && parents && (
          <fieldset className="field">
            <legend>{t('Orang tua yang sama')}</legend>
            {parents.length ? (
              parents.slice(0, 4).map((parent) => (
                <Label className="checkbox" key={parent.id}>
                  <Checkbox
                    checked={sharedParents.includes(parent.id)}
                    disabled={!sharedParents.includes(parent.id) && sharedParents.length > 1}
                    onCheckedChange={(checked) =>
                      setSharedParents((ids) =>
                        checked === true
                          ? [...ids, parent.id]
                          : ids.filter((id) => id !== parent.id),
                      )
                    }
                  />
                  {parent.name}
                </Label>
              ))
            ) : (
              <p className="error">
                {t('Orang tuanya belum dicatat. Tambahkan orang tuanya terlebih dahulu.')}
              </p>
            )}
          </fieldset>
        )}
        <fieldset className="field choice-field">
          <legend>
            {t(linking ? 'Siapa yang ditambahkan?' : 'Jenis kelamin')}
            {!person && <span className="required-mark" aria-hidden="true" />}
          </legend>
          <div className="choices">
            {(
              [
                ['male', genderLabels[linking ? as : 'none'][0]],
                ['female', genderLabels[linking ? as : 'none'][1]],
                ['unknown', 'Belum tahu'],
              ] as const
            ).map(([gender, label]) => (
              <label key={gender}>
                <input
                  type="radio"
                  name="gender"
                  required
                  value={gender}
                  checked={values.gender === gender}
                  onChange={() => set('gender', gender)}
                />
                <span>{t(label)}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {linking && firstParent && (
          <Label className="checkbox">
            <Checkbox checked={couple} onCheckedChange={(checked) => setCouple(checked === true)} />
            {t(`Pasangan dari ${firstParent.name}`)}
          </Label>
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
        {person && !suggest && photoEditor}
        <div className="form-grid">
          <Field label={t('Nama lengkap *')} error={errorFor('name')}>
            <Input
              required
              maxLength={120}
              value={values.name}
              onChange={(e) => set('name', e.target.value)}
              autoFocus={!suggest && (!propose || !!propose.of)}
            />
          </Field>
          {!person && !blocked && !!matches.length && matchList(false)}
          <Field label={t('Nama panggilan (pisahkan dengan koma)')} error={errorFor('nicknames')}>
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
          <DateField
            value={values.dob}
            error={errorFor('dob')}
            approx={values.dobApprox}
            onApprox={(value) => set('dobApprox', value)}
            onChange={(value) => set('dob', value)}
          />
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
            approx={values.dodApprox}
            onApprox={(value) => set('dodApprox', value)}
            onChange={(value) => set('dod', value)}
          />
        )}
        <details
          className="editor-more"
          open={more}
          onToggle={(event) => setMore(event.currentTarget.open)}
        >
          <summary>{t('Tambah detail lain')}</summary>
          <div className="editor-more-fields">
            {(!person || suggest) && photoEditor}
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
            {linking && as === 'partner' && (
              <DateField
                label="Tanggal menikah"
                value={married}
                onChange={setMarried}
                inputRef={marriedInput}
              />
            )}
            <div className="form-grid">
              {nicknameText.includes(',') && (
                <Field label={t('Nama panggilan utama')} error={errorFor('nickname')}>
                  <NativeSelect
                    aria-label={t('Nama panggilan utama')}
                    value={values.nickname}
                    onChange={(e) => set('nickname', e.target.value)}
                  >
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
              )}
              <Field label={t('Tempat lahir')} error={errorFor('birthplace')}>
                <Input
                  placeholder={t('Kota atau desa')}
                  maxLength={300}
                  value={values.birthplace}
                  onChange={(e) => set('birthplace', e.target.value)}
                />
              </Field>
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
              {values.deceased && (
                <Field label={t('Dimakamkan di')} error={errorFor('burialPlace')}>
                  <Input
                    placeholder={t('Nama makam, kota')}
                    maxLength={300}
                    value={values.burialPlace}
                    onChange={(e) => set('burialPlace', e.target.value)}
                  />
                </Field>
              )}
            </div>
            {!(suggest && contactsHidden) && (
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
            )}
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
            {!suggest && (
              <>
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
                <Label className="checkbox">
                  <Checkbox
                    checked={values.contactsPrivate}
                    onCheckedChange={(value) => set('contactsPrivate', value === true)}
                  />
                  {t('Sembunyikan kontak dari kerabat lain')}
                </Label>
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
                    onClick={() =>
                      set('socialLinks', [...values.socialLinks, { label: '', url: '' }])
                    }
                  >
                    {t('Tambah media sosial')}
                  </Button>
                </section>
              </>
            )}
            <Field label={t('Cerita singkat')} error={errorFor('biography')}>
              <Textarea
                rows={3}
                maxLength={3000}
                value={values.biography}
                onChange={(e) => set('biography', e.target.value)}
              />
            </Field>
          </div>
        </details>
        {suggest && noteField}
        <div className="form-actions">
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {blocked && matchList(true)}
          <Button
            variant="outline"
            type="button"

            className={linking ? 'cancel-action' : ''}
            onClick={async () => {
              if (await confirmDiscard()) onClose();
            }}
          >
            {t('Batal')}
          </Button>
          {linking && onAdded && !blocked && (
            <Button
              type="button"
              variant="outline"
              disabled={busy || photoBusy || !!cropImage}
              onClick={() => {
                again.current = true;
                form.current?.requestSubmit();
              }}
            >
              {t(requestMode ? 'Kirim & tambah lagi' : 'Simpan & tambah lagi')}
            </Button>
          )}
          <Button
            type="submit"

            aria-busy={busy || photoBusy}
            disabled={busy || photoBusy || !!cropImage}
          >
            {busy
              ? t('Menyimpan…')
              : t(review ? 'Simpan & setujui' : requestMode ? 'Kirim permintaan' : 'Simpan profil')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
