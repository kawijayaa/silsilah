'use client';
import { useId, useRef, useState, type RefObject } from 'react';
import { CalendarDays } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { id as indonesian, enUS } from 'date-fns/locale';
import { formatDate, parseDateInput } from '@/lib/dates';
import { usePreferences } from './Preferences';
import { useProgress } from './progress';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Calendar } from './ui/calendar';
import { Popover, PopoverTrigger, PopoverContent } from './ui/popover';
/** An unfinished date never reaches onChange, so saving without this check would lose it. */
export const dateIsValid = (input: RefObject<HTMLInputElement | null>) =>
  input.current?.reportValidity() ?? true;
export default function DateField({
  value,
  onChange,
  label = 'Tanggal lahir',
  error,
  approx,
  onApprox,
  inputRef,
}: {
  label?: string;
  error?: string;
  value: string;
  onChange: (value: string) => void;
  /** Offers to mark the date as a guess. */
  approx?: boolean;
  onApprox?: (approx: boolean) => void;
  /** Lets a caller that saves without submitting a form check the date with dateIsValid. */
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  const { t, locale } = usePreferences();
  const fieldId = useId();
  const ownRef = useRef<HTMLInputElement>(null);
  const input = inputRef || ownRef;
  const [text, setText] = useState(formatDate(value));
  // Invalid/incomplete typing is still progress, even before a valid date can
  // be committed to the parent form.
  useProgress(text !== formatDate(value));
  const [open, setOpen] = useState(false);
  const dateFor = (v: string) =>
    v ? parseISO(v.length === 4 ? `${v}-01-01` : v.length === 7 ? `${v}-01` : v) : new Date();
  const [month, setMonth] = useState(() => dateFor(value));
  const firstYear = new Date(0);
  firstYear.setFullYear(1, 0, 1);
  const pickerLabel = t(`Pilih ${label.toLowerCase()}`);
  return (
    <div className="field">
      <span>
        <label htmlFor={fieldId}>{t(label)}</label>
      </span>
      <div className="date-field">
        <Input
          id={fieldId}
          ref={input}
          type="text"
          inputMode="numeric"
          placeholder="DD/MM/YYYY"
          maxLength={10}
          value={text}
          onChange={(event) => {
            const raw = event.target.value;
            setText(raw);
            const parsed = parseDateInput(raw);
            event.target.setCustomValidity(
              parsed === null ? t('Gunakan DD/MM/YYYY, MM/YYYY, atau YYYY.') : '',
            );
            if (parsed !== null) {
              onChange(parsed);
              if (parsed) setMonth(dateFor(parsed));
            }
          }}
        />
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="date-picker-button"
              aria-label={pickerLabel}
            >
              <CalendarDays size={21} />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="date-calendar" align="end" aria-label={pickerLabel}>
            <Calendar
              mode="single"
              captionLayout="dropdown"
              month={month}
              onMonthChange={setMonth}
              startMonth={firstYear}
              endMonth={new Date()}
              locale={locale === 'id' ? indonesian : enUS}
              selected={value.length === 10 ? parseISO(value) : undefined}
              disabled={{ after: new Date() }}
              labels={{
                labelMonthDropdown: () => t('Pilih bulan'),
                labelYearDropdown: () => t('Pilih tahun'),
                labelNext: () => t('Bulan berikutnya'),
                labelPrevious: () => t('Bulan sebelumnya'),
              }}
              formatters={{
                formatMonthDropdown: (date) =>
                  date.toLocaleString(locale === 'id' ? 'id-ID' : 'en-US', { month: 'long' }),
              }}
              onSelect={(date) => {
                if (!date) return;
                const iso = format(date, 'yyyy-MM-dd');
                onChange(iso);
                setText(formatDate(iso));
                input.current?.setCustomValidity('');
                setOpen(false);
              }}
            />
          </PopoverContent>
        </Popover>
      </div>
      <small>{t('Tanggal lengkap, bulan/tahun, atau tahun saja.')}</small>
      {onApprox && !!value && (
        <Label className="checkbox">
          <Checkbox checked={!!approx} onCheckedChange={(checked) => onApprox(checked === true)} />
          {t('Tanggal ini perkiraan')}
        </Label>
      )}
      {error && (
        <small className="field-error" role="alert">
          {error}
        </small>
      )}
    </div>
  );
}
