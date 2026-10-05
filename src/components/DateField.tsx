'use client';
import { useId, useRef, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { formatDate, parseDateInput } from '@/lib/dates';
import { usePreferences } from './Preferences';
export default function DateField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = usePreferences();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(formatDate(value));
  const today = new Date();
  const max = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  return (
    <div className="field">
      <label htmlFor={id}>{t('Tanggal lahir')}</label>
      <div className="date-field">
        <input
          id={id}
          ref={input}
          type="text"
          inputMode="numeric"
          placeholder="DD/MM/YYYY"
          maxLength={10}
          value={text}
          onChange={(e) => {
            const raw = e.target.value;
            setText(raw);
            const parsed = parseDateInput(raw);
            e.target.setCustomValidity(
              parsed === null ? t('Gunakan DD/MM/YYYY, MM/YYYY, atau YYYY.') : '',
            );
            if (parsed !== null) onChange(parsed);
          }}
        />
        <label className="date-picker-button" title={t('Pilih tanggal lahir')}>
          <CalendarDays size={21} />
          <input
            type="date"
            onClick={(e) => {
              try {
                e.currentTarget.showPicker?.();
              } catch {
                /* Native input remains available in browsers without showPicker. */
              }
            }}
            aria-label={t('Pilih tanggal lahir')}
            min="0001-01-01"
            max={max}
            value={value.length === 10 ? value : ''}
            onChange={(e) => {
              onChange(e.target.value);
              setText(formatDate(e.target.value));
              input.current?.setCustomValidity('');
            }}
          />
        </label>
      </div>
      <small>{t('Tanggal lengkap, bulan/tahun, atau tahun saja.')}</small>
    </div>
  );
}
