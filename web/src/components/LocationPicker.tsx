import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18nContext';

interface LocationPickerProps {
  value: string;
  options: string[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
}

function compact(text: string) {
  return text
    .toLocaleLowerCase('tr-TR')
    .replace(/İ/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/[^a-z0-9]/g, '');
}

function resolveCanonical(raw: string, options: string[]): string | null {
  const key = compact(raw);
  if (!key) return null;
  const exact = options.find((opt) => compact(opt) === key);
  return exact || null;
}

export function LocationPicker({
  value,
  options,
  onChange,
  placeholder,
  disabled,
}: LocationPickerProps) {
  const { t } = useI18n();
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(value);
  const resolvedPlaceholder = placeholder || t('locPickerPlaceholder');

  useEffect(() => {
    setQuery(value);
  }, [value]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim();
    if (!q) return options;
    const key = compact(q);
    const matches = options.filter((opt) => {
      const optKey = compact(opt);
      const label = opt.toLocaleLowerCase('tr-TR');
      return optKey.includes(key) || label.includes(q.toLocaleLowerCase('tr-TR'));
    });
    if (matches.length === 0 && compact(q) === compact(value)) {
      return options;
    }
    return matches;
  }, [options, query, value]);

  function select(opt: string) {
    onChange(opt);
    setQuery(opt);
    setOpen(false);
  }

  function commitTyped() {
    const canonical = resolveCanonical(query, options);
    if (canonical) {
      onChange(canonical);
      setQuery(canonical);
    }
  }

  return (
    <div className="location-picker" ref={rootRef}>
      <div className="location-picker-field">
        <input
          className="input"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="off"
          disabled={disabled}
          value={query}
          placeholder={resolvedPlaceholder}
          onChange={(e) => {
            const next = e.target.value;
            setQuery(next);
            const canonical = resolveCanonical(next, options);
            onChange(canonical || next);
            if (canonical) setQuery(canonical);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={() => commitTyped()}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false);
            if (e.key === 'ArrowDown') setOpen(true);
            if (e.key === 'Enter' && open && filtered[0]) {
              e.preventDefault();
              select(filtered[0]);
            }
          }}
        />
        <button
          type="button"
          className="location-picker-toggle"
          tabIndex={-1}
          aria-label={t('locPickerOpen')}
          disabled={disabled}
          onClick={() => setOpen((v) => !v)}
        >
          ▾
        </button>
      </div>

      {open && (
        <ul id={listId} className="location-picker-list" role="listbox">
          {filtered.length === 0 ? (
            <li className="location-picker-empty muted">{t('locPickerEmpty')}</li>
          ) : (
            filtered.map((opt) => (
              <li key={opt} role="option" aria-selected={opt === value}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => select(opt)}
                >
                  {opt}
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
