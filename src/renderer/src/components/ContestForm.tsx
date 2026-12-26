import { useState } from 'react'
import { faCheck, faChevronLeft, faChevronRight, faPen, faRotate, faShuffle, faSitemap, faUser, faUserGroup, faWandMagicSparkles } from '@fortawesome/free-solid-svg-icons'
import {
  AVAILABLE_COURSES,
  COMPOSITION_FORMATIONS,
  COURSE_COMPOSITIONS,
  DEFAULT_CONFIGURATION,
  DEFAULT_POINTS,
  DISCIPLINES,
  FORMATION_SIZE,
  hasPools,
  isCompositionAvailable,
  isWithin,
  LABELS,
  MINUTES_CHOICES,
  MINUTES_RANGE,
  POINTS_CHOICES,
  POINTS_RANGE,
  winningPoints,
  type ContestConfiguration,
  type ContestFile,
  type Formation
} from '@engine/index'
import { t } from '@shared/i18n'
import { upsertContest } from '../lib/contests'
import { durationLabel, formationLabel, partySettingsLabel } from '../lib/format'
import { useDialogs } from '../lib/dialogs'
import { Icon } from './ui'
import { track } from '../lib/analytics'

type Step = 'name' | 'course' | 'composition' | 'teams' | 'parties' | 'summary'

const STEP_LABELS: Record<Step, string> = {
  name: 'wizard_step_name',
  course: 'wizard_step_course',
  composition: 'wizard_step_composition',
  teams: 'wizard_step_teams',
  parties: 'wizard_step_parties',
  summary: 'wizard_step_summary'
}

const STEP_QUESTIONS: Record<Step, string> = {
  name: 'wizard_question_name',
  course: 'wizard_question_course',
  composition: 'wizard_question_composition',
  teams: 'wizard_question_teams',
  parties: 'wizard_question_parties',
  summary: 'wizard_question_summary'
}

/** Nom proposé d'un clic : « Concours du samedi 19 décembre ». */
function suggestedName(): string {
  return t('wizard_name_suggestion', {
    date: new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
  })
}

function playersLabel(formation: Formation): string {
  const count = FORMATION_SIZE[formation]
  return t(count > 1 ? 'wizard_players_many' : 'wizard_players_one', { count })
}

/** Grandes cartes à choix unique, avec une précision courte sous chaque option. */
function BigChoices<T extends string>({
  name,
  label,
  value,
  options,
  title,
  caption,
  visual,
  onChange
}: {
  name: string
  label: string
  value: T | null
  options: readonly T[]
  title: (option: T) => string
  caption?: (option: T) => string
  visual?: (option: T) => React.ReactNode
  onChange: (value: T) => void
}) {
  return (
    <fieldset className="big-choices">
      <legend className="sr-only">{label}</legend>
      {options.map((option) => (
        <label key={option} className="big-choice">
          <input type="radio" name={name} value={option} checked={option === value} onChange={() => onChange(option)} />
          {visual && <span className="big-choice-visual">{visual(option)}</span>}
          <span className="big-choice-title">{title(option)}</span>
          {caption && <span className="big-choice-caption">{caption(option)}</span>}
        </label>
      ))}
    </fieldset>
  )
}

function Players({ formation }: { formation: Formation }) {
  return (
    <>
      {Array.from({ length: FORMATION_SIZE[formation] }, (_, index) => (
        <Icon key={index} icon={faUser} />
      ))}
    </>
  )
}

/** Un nombre à choisir : les valeurs courantes en pastilles, ou « Autre » pour écrire la sienne. */
function MeasureChoices<T extends number | null>({ name, legend, value, options, label, range, unit, start, onChange }: {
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

/**
 * Assistant de création, pensé pour des personnes peu habituées à l'informatique : une question par
 * écran, sans jargon. Une étape où un seul choix est disponible (déroulement) n'est pas montrée ;
 * elle reviendra d'elle-même quand d'autres choix seront pris en charge.
 */
export function ContestForm({ onCreated }: { onCreated: (file: ContestFile) => void }) {
  const dialogs = useDialogs()
  const [name, setName] = useState('')
  const [configuration, setConfiguration] = useState<ContestConfiguration>(DEFAULT_CONFIGURATION)
  const [formation, setFormation] = useState<Formation | null>(null)
  const [busy, setBusy] = useState(false)

  // La mêlée tournante n'est pas un choix à part : c'est une option de la mêlée.
  const compositions = COURSE_COMPOSITIONS[configuration.course].filter(
    (composition) => isCompositionAvailable(composition) && composition !== 'ROTATING_SCRUM'
  )
  const rotating = configuration.composition === 'ROTATING_SCRUM'
  const steps: Step[] = [
    'name',
    ...(AVAILABLE_COURSES.length > 1 ? (['course'] as const) : []),
    ...(compositions.length > 1 ? (['composition'] as const) : []),
    'teams',
    'parties',
    'summary'
  ]
  const [index, setIndex] = useState(0)
  const step: Step = steps[Math.min(index, steps.length - 1)] ?? 'name'
  const formations = COMPOSITION_FORMATIONS[configuration.composition]

  const update = (change: Partial<ContestConfiguration>) => setConfiguration((current) => ({ ...current, ...change }))
  const named = name.trim().length > 0
  const measured = isWithin(configuration.points, POINTS_RANGE) && isWithin(configuration.minutes, MINUTES_RANGE)
  const ready = step === 'name' ? named : step === 'teams' ? formation !== null : step === 'parties' ? measured : true
  const goTo = (target: Step) => setIndex(steps.indexOf(target))

  const next = async () => {
    if (!ready) return
    if (step !== 'summary') {
      setIndex(index + 1)
      return
    }
    if (!formation) return
    const { consolation, points, minutes, ...base } = configuration
    const final: ContestConfiguration = {
      ...base,
      formation,
      ...(hasPools(configuration) && consolation ? { consolation } : {}),
      ...(points === undefined ? {} : { points }),
      ...(minutes === undefined ? {} : { minutes })
    }
    setBusy(true)
    const file = dialogs.check(await window.pm.createContest(name.trim(), final), t('add_contest_failed_title'))
    setBusy(false)
    if (file) {
      track('contest_created', { course: final.course, composition: final.composition, formation: final.formation })
      upsertContest(file)
      onCreated(file)
    }
  }

  return (
    <div className="wizard">
      <form
        className="wizard-card card"
        onSubmit={(event) => {
          event.preventDefault()
          void next()
        }}
      >
        <ol className="stepper" style={{ gridTemplateColumns: `repeat(${steps.length}, 1fr)` }} aria-label={t('contest_form_title')}>
          {steps.map((entry, position) => {
            const status = position < index ? 'done' : position === index ? 'current' : ''
            return (
              <li key={entry} className={status} aria-current={position === index ? 'step' : undefined}>
                <span className="step-mark">{position < index ? <Icon icon={faCheck} /> : position + 1}</span>
                {t(STEP_LABELS[entry])}
              </li>
            )
          })}
        </ol>

        <h1 className="wizard-question">{t(STEP_QUESTIONS[step])}</h1>

        {step === 'name' && (
          <div className="field wizard-name">
            <label className="form-label" htmlFor="contest-name">
              {t('contest_form_contest_name')}
            </label>
            <input
              id="contest-name"
              className="form-control lg"
              maxLength={200}
              autoFocus
              autoComplete="off"
              placeholder={t('wizard_name_placeholder')}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            {!named && (
              <button type="button" className="btn outline-secondary suggestion" onClick={() => setName(suggestedName())}>
                <Icon icon={faWandMagicSparkles} />
                {t('wizard_name_use', { name: suggestedName() })}
              </button>
            )}
          </div>
        )}

        {step === 'course' && (
          <>
            <BigChoices
              name="course"
              label={t('wizard_question_course')}
              value={configuration.course}
              options={AVAILABLE_COURSES}
              title={(course) => t(LABELS.course[course][0])}
              caption={(course) => t(LABELS.course[course][1])}
              visual={(course) => <Icon icon={course === 'POOLS_DAM' ? faSitemap : faRotate} />}
              onChange={(course) =>
                // La mêlée tournante n'existe pas avec des poules : les équipes doivent durer.
                update({ course, ...(COURSE_COMPOSITIONS[course].includes(configuration.composition) ? {} : { composition: 'SCRUM' }) })
              }
            />
            {hasPools(configuration) && (
              <label className="form-switch wizard-option">
                <input
                  type="checkbox"
                  role="switch"
                  checked={configuration.consolation ?? false}
                  onChange={(event) => update({ consolation: event.target.checked })}
                />
                <span>
                  <strong>{t('pools_consolation_option')}</strong>
                  <span className="wizard-option-caption">{t(configuration.consolation ? 'pools_consolation_on' : 'pools_consolation_off')}</span>
                </span>
              </label>
            )}
          </>
        )}

        {step === 'composition' && (
          <>
            <BigChoices
              name="composition"
              label={t('wizard_question_composition')}
              value={rotating ? 'SCRUM' : configuration.composition}
              options={compositions}
              title={(composition) => t(LABELS.composition[composition][0])}
              caption={(composition) => t(LABELS.composition[composition][1])}
              visual={(composition) => <Icon icon={composition === 'SELECTION' ? faUserGroup : faShuffle} />}
              onChange={(composition) => {
                update({ composition })
                if (formation && !COMPOSITION_FORMATIONS[composition].includes(formation)) setFormation(null)
              }}
            />
            {COURSE_COMPOSITIONS[configuration.course].includes('ROTATING_SCRUM') && configuration.composition !== 'SELECTION' && (
              <label className="form-switch wizard-option">
                <input
                  type="checkbox"
                  role="switch"
                  checked={rotating}
                  onChange={(event) => update({ composition: event.target.checked ? 'ROTATING_SCRUM' : 'SCRUM' })}
                />
                <span>
                  <strong>{t('scrum_rotating_option')}</strong>
                  <span className="wizard-option-caption">{t(rotating ? 'scrum_rotating_on' : 'scrum_rotating_off')}</span>
                </span>
              </label>
            )}
          </>
        )}

        {step === 'teams' && (
          <>
            <BigChoices
              name="formation"
              label={t('wizard_question_teams')}
              value={formation}
              options={formations}
              title={(option) => t(LABELS.formation[option][0])}
              caption={playersLabel}
              visual={(option) => <Players formation={option} />}
              onChange={setFormation}
            />
            <fieldset className="discipline-pills">
              <legend>{t('wizard_discipline')}</legend>
              {DISCIPLINES.map((discipline) => (
                <label key={discipline} className="pill">
                  <input
                    type="radio"
                    name="discipline"
                    value={discipline}
                    checked={configuration.discipline === discipline}
                    onChange={() => update({ discipline })}
                  />
                  {t(LABELS.discipline[discipline][0])}
                </label>
              ))}
            </fieldset>
          </>
        )}

        {step === 'parties' && (
          <>
            <MeasureChoices
              name="points"
              legend={t('party_settings_points')}
              value={winningPoints(configuration)}
              options={POINTS_CHOICES}
              label={(option) => t('party_settings_points_option', { points: option })}
              range={POINTS_RANGE}
              unit={t('party_settings_points_unit')}
              start={DEFAULT_POINTS}
              onChange={(points) => update({ points: points === DEFAULT_POINTS ? undefined : points })}
            />
            <MeasureChoices
              name="minutes"
              legend={t('party_settings_minutes')}
              value={configuration.minutes ?? null}
              options={MINUTES_CHOICES}
              label={(option) => (option === null ? t('party_settings_no_limit') : durationLabel(option))}
              range={MINUTES_RANGE}
              unit={t('party_settings_minutes_unit')}
              start={60}
              onChange={(minutes) => update({ minutes: minutes ?? undefined })}
            />
            <p className="score-note">
              {t(configuration.minutes === undefined ? 'party_settings_note_free' : 'party_settings_note_timed')}
            </p>
          </>
        )}

        {step === 'summary' && formation && (
          <dl className="wizard-summary">
            <div>
              <dt>{t('wizard_summary_name')}</dt>
              <dd>{name.trim()}</dd>
              <button type="button" className="btn outline-secondary sm" onClick={() => goTo('name')}>
                <Icon icon={faPen} />
                {t('wizard_change')}
              </button>
            </div>
            <div>
              <dt>{t('wizard_summary_teams')}</dt>
              <dd>
                {formationLabel({ ...configuration, formation })} · {playersLabel(formation)} ·{' '}
                {t(LABELS.discipline[configuration.discipline][0])}
              </dd>
              <button type="button" className="btn outline-secondary sm" onClick={() => goTo('teams')}>
                <Icon icon={faPen} />
                {t('wizard_change')}
              </button>
            </div>
            <div>
              <dt>{t('wizard_summary_course')}</dt>
              <dd>
                {t(hasPools(configuration) ? (configuration.consolation ? 'pools_summary_consolation' : 'pools_summary') : 'wizard_summary_course_text')}
              </dd>
              <button type="button" className="btn outline-secondary sm" onClick={() => goTo('course')}>
                <Icon icon={faPen} />
                {t('wizard_change')}
              </button>
            </div>
            <div>
              <dt>{t('wizard_summary_parties')}</dt>
              <dd>{partySettingsLabel(configuration)}</dd>
              <button type="button" className="btn outline-secondary sm" onClick={() => goTo('parties')}>
                <Icon icon={faPen} />
                {t('wizard_change')}
              </button>
            </div>
          </dl>
        )}

        <div className="wizard-actions">
          {index > 0 ? (
            <button type="button" className="btn outline-secondary lg" onClick={() => setIndex(index - 1)}>
              <Icon icon={faChevronLeft} />
              {t('back')}
            </button>
          ) : (
            <span />
          )}
          {step !== 'summary' ? (
            <button type="submit" className="btn lg" disabled={!ready}>
              {t('next')}
              <Icon icon={faChevronRight} />
            </button>
          ) : (
            <button type="submit" className="btn lg" disabled={busy}>
              <Icon icon={faCheck} />
              {t('contest_form_create_button')}
            </button>
          )}
        </div>
      </form>
    </div>
  )
}
