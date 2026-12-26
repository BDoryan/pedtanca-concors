import { useState } from 'react'
import { isWithin, MINUTES_CHOICES, MINUTES_RANGE } from '@engine/index'
import { t } from '@shared/i18n'
import { durationLabel } from '../lib/format'

/** Un nombre à choisir : les valeurs courantes en pastilles, ou « Autre » pour écrire la sienne. */
export function MeasureChoices<T extends number | null>({ name, legend, value, options, label, range, unit, start, onChange }: {
  name: string
  legend: string
  value: T | number
  options: readonly T[]
  label: (option: T) => string
  range: { min: number; max: number }
  unit: string
  /** Valeur écrite d'avance quand on choisit « Autre » sans avoir de nombre. */
  start: number
  onChange: (value: T | number) => void
}) {
  const [custom, setCustom] = useState(!options.some((option) => option === value))
  // Le texte tapé est gardé tel quel : un champ vide ou une valeur hors limites bloque « Suivant ».
  const [draft, setDraft] = useState(String(value || ''))
  const write = (text: string) => {
    setDraft(text)
    onChange(Number(text))
  }
  return (
    <fieldset className="pill-choices">
      <legend>{legend}</legend>
      {options.map((option) => (
        <label key={String(option)} className="pill">
          <input
            type="radio"
            name={name}
            checked={!custom && option === value}
            onChange={() => {
              setCustom(false)
              onChange(option)
            }}
          />
          {label(option)}
        </label>
      ))}
      <label className="pill">
        <input
          type="radio"
          name={name}
          checked={custom}
          onChange={() => {
            setCustom(true)
            write(String(value ?? start))
          }}
        />
        {t('party_settings_custom')}
      </label>
      {custom && (
        <div className="custom-value">
          <input
            type="number"
            inputMode="numeric"
            className="form-control"
            autoFocus
            min={range.min}
            max={range.max}
            value={draft}
            aria-label={legend}
            aria-invalid={!isWithin(Number(draft), range)}
            aria-describedby={`${name}-range`}
            onFocus={(event) => event.target.select()}
            onChange={(event) => write(event.target.value)}
          />
          <span>{unit}</span>
          <span className="custom-value-range" id={`${name}-range`}>
            {t('party_settings_range', range)}
          </span>
        </div>
      )}
    </fieldset>
  )
}

/** Durée limite des parties, en minutes ; null : sans limite. */
export function MinutesChoices({ value, onChange }: { value: number | null; onChange: (value: number | null) => void }) {
  return (
    <MeasureChoices<number | null>
      name="minutes"
      legend={t('party_settings_minutes')}
      value={value}
      options={MINUTES_CHOICES}
      label={(option) => (option === null ? t('party_settings_no_limit') : durationLabel(option))}
      range={MINUTES_RANGE}
      unit={t('party_settings_minutes_unit')}
      start={60}
      onChange={onChange}
    />
  )
}
