'use client';

import { Users } from 'lucide-react';
import type { Summary } from '@/lib/types';
import { usePreferences } from './Preferences';
import { Avatar, PersonPicker } from './shared';

/** Shared reference/member selection for both relationship tools. */
export default function RelationMemberPicker({
  label,
  person,
  placeholder,
  onSelect,
}: {
  label: string;
  person: Summary | null;
  placeholder: string;
  onSelect: (person: Summary) => void;
}) {
  const { t } = usePreferences();
  return (
    <div className="relation-member-field" role="group" aria-label={t(label)}>
      <span className="relation-field-label">{t(label)}</span>
      <div className={`chosen-person${person ? '' : ' placeholder'}`}>
        {person ? (
          <>
            <Avatar person={person} />
            <span>
              <strong>{person.name}</strong>
              <small>{person.nickname || t('Anggota keluarga')}</small>
            </span>
          </>
        ) : (
          <>
            <Users size={28} aria-hidden="true" />
            <span>{t('Pilih anggota keluarga')}</span>
          </>
        )}
      </div>
      <PersonPicker placeholder={t(placeholder)} onSelect={onSelect} />
    </div>
  );
}
