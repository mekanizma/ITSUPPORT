import { useEffect, useMemo, useState } from 'react';
import { useI18n } from '../i18n/I18nContext';
import type { TicketLocation } from '../types';
import { LocationPicker } from './LocationPicker';

export const CAMPUS_OPTIONS: Array<{
  id: TicketLocation;
  labelKey:
    | 'locCatalkoy'
    | 'locSerinli'
    | 'locLiman'
    | 'locSunrays'
    | 'locAltinkaya'
    | 'locDisHekimligi';
}> = [
  { id: 'CATALKOY', labelKey: 'locCatalkoy' },
  { id: 'SERINLI', labelKey: 'locSerinli' },
  { id: 'LIMAN', labelKey: 'locLiman' },
  { id: 'SUNRAYS', labelKey: 'locSunrays' },
  { id: 'ALTINKAYA', labelKey: 'locAltinkaya' },
  { id: 'DIS_HEKIMLIGI', labelKey: 'locDisHekimligi' },
];

const CAMPUS_IDS = new Set(CAMPUS_OPTIONS.map((c) => c.id));

function parseExisting(value: string): { campus: TicketLocation | ''; room: string; free: string } {
  const raw = value.trim();
  if (!raw) return { campus: '', room: '', free: '' };

  const compact = raw
    .toLocaleUpperCase('tr-TR')
    .replace(/İ/g, 'I')
    .replace(/[^A-Z0-9]/g, '');

  for (const opt of CAMPUS_OPTIONS) {
    const aliases: Record<string, string[]> = {
      CATALKOY: ['CATALKOY', 'CATALKOYYERLESKESI'],
      SERINLI: ['SERINLI', 'SERINLIYERLESKESI'],
      LIMAN: ['LIMAN', 'LIMANYERLESKESI'],
      SUNRAYS: ['SUNRAYS', 'SUNRAYSYERLESKESI'],
      ALTINKAYA: ['ALTINKAYA', 'ALTINKAYAYERLESKESI'],
      DIS_HEKIMLIGI: ['DISHEKIMLIGI', 'DISHEKIMLIGIFAKULTESI', 'DISFAKULTESI'],
    };
    const keys = aliases[opt.id] || [];
    for (const key of keys) {
      if (compact.startsWith(key) || compact.includes(key)) {
        const parts = raw.split(/[·•\-–|/]/).map((p) => p.trim());
        if (parts.length >= 2) {
          return { campus: opt.id, room: parts.slice(1).join(' · '), free: '' };
        }
        const roomMatch = raw.match(/(\d{1,4}|oda\s*\d{1,4})/i);
        return {
          campus: opt.id,
          room: roomMatch ? roomMatch[1] : '',
          free: '',
        };
      }
    }
  }

  return { campus: '', room: '', free: raw };
}

interface CampusLocationFieldsProps {
  value: string;
  options: string[];
  onChange: (value: string) => void;
  disabled?: boolean;
}

export function CampusLocationFields({
  value,
  options,
  onChange,
  disabled,
}: CampusLocationFieldsProps) {
  const { t, lang } = useI18n();
  const parsed = useMemo(() => parseExisting(value), [value]);
  const [mode, setMode] = useState<'campus' | 'room'>(() =>
    parsed.campus ? 'campus' : 'room',
  );
  const [campus, setCampus] = useState<TicketLocation | ''>(parsed.campus);
  const [room, setRoom] = useState(parsed.room);
  const [freeText, setFreeText] = useState(parsed.free);

  useEffect(() => {
    const next = parseExisting(value);
    setCampus(next.campus);
    setRoom(next.room);
    setFreeText(next.free);
    setMode(next.campus ? 'campus' : 'room');
  }, [value]);

  function emitCampus(nextCampus: TicketLocation | '', nextRoom: string) {
    if (!nextCampus) {
      onChange(nextRoom.trim());
      return;
    }
    const label = t(
      CAMPUS_OPTIONS.find((c) => c.id === nextCampus)!.labelKey,
    );
    const short =
      lang === 'en'
        ? label.replace(/ Campus$/i, '').replace(/^Faculty of /i, '')
        : label.replace(/ Yerleşkesi$/i, '').replace(/ Fakültesi$/i, '');
    const roomText = nextRoom.trim();
    onChange(roomText ? `${short} · ${roomText}` : label);
  }

  const roomOptions = options.filter((o) => !CAMPUS_OPTIONS.some((c) => o.includes(c.id) || o === t(c.labelKey)));

  return (
    <div className="campus-location-fields">
      <div className="campus-mode-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          className={`chip ${mode === 'room' ? 'active' : ''}`}
          aria-selected={mode === 'room'}
          disabled={disabled}
          onClick={() => setMode('room')}
        >
          {t('buildingRooms')}
        </button>
        <button
          type="button"
          role="tab"
          className={`chip ${mode === 'campus' ? 'active' : ''}`}
          aria-selected={mode === 'campus'}
          disabled={disabled}
          onClick={() => setMode('campus')}
        >
          {t('campusDorm')}
        </button>
      </div>

      {mode === 'campus' ? (
        <div className="form-stack" style={{ gap: 10 }}>
          <label>
            {t('selectCampus')}
            <select
              className="select"
              disabled={disabled}
              value={campus}
              onChange={(e) => {
                const next = e.target.value as TicketLocation | '';
                setCampus(next);
                emitCampus(next, room);
              }}
            >
              <option value="">{t('selectCampusPlaceholder')}</option>
              {CAMPUS_OPTIONS.map((c) => (
                <option key={c.id} value={c.id}>
                  {t(c.labelKey)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('roomOrLocation')}
            <input
              className="input"
              disabled={disabled || !campus}
              value={room}
              onChange={(e) => {
                setRoom(e.target.value);
                emitCampus(campus, e.target.value);
              }}
              placeholder={t('roomOrLocationPlaceholder')}
            />
          </label>
        </div>
      ) : (
        <LocationPicker
          value={freeText || value}
          options={roomOptions}
          disabled={disabled}
          onChange={(next) => {
            setFreeText(next);
            setCampus('');
            setRoom('');
            onChange(next);
          }}
        />
      )}
    </div>
  );
}

export function isCampusLocationId(id: string) {
  return CAMPUS_IDS.has(id as TicketLocation);
}
