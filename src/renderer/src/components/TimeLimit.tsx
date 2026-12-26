import { useState } from 'react'
import { isWithin, MINUTES_RANGE, type ContestState } from '@engine/index'
import { faPen, faStopwatch } from '@fortawesome/free-solid-svg-icons'
import { t } from '@shared/i18n'
import { upsertContest } from '../lib/contests'
import { DialogFrame, useDialogs } from '../lib/dialogs'
import { durationLabel } from '../lib/format'
import { MinutesChoices } from './MeasureChoices'
import { Icon } from './ui'

function TimeLimitDialog({ initial, onSubmit, close }: { initial: number | null; onSubmit: (minutes: number | null) => void; close: () => void }) {
  const [minutes, setMinutes] = useState(initial)
  const submit = () => {
    if (!isWithin(minutes ?? undefined, MINUTES_RANGE)) return
    close()
    if (minutes !== initial) onSubmit(minutes)
  }
  return (
    <DialogFrame
      type="primary"
      icon={faStopwatch}
      title={t('time_limit_title')}
      buttons={[
        { label: t('cancel'), style: 'flat' },
        { label: t('terrains_save'), style: 'success' }
      ]}
      onDismiss={close}
      onButton={(index) => (index === 1 ? submit() : close())}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <MinutesChoices value={minutes} onChange={setMinutes} />
      </form>
      <p className="score-note">{t('time_limit_note')}</p>
    </DialogFrame>
  )
}

/** « Durée limite » dans l'en-tête du concours, à côté des terrains : un clic pour l'ajouter, la changer ou la retirer. */
export function TimeLimitStat({ state }: { state: ContestState }) {
  const dialogs = useDialogs()
  const finished = state.status === 'FINISH'
  const minutes = state.configuration.minutes ?? null
  const open = () =>
    dialogs.open((close) => (
      <TimeLimitDialog
        initial={minutes}
        close={close}
        onSubmit={async (value) => {
          const file = dialogs.check(await window.pm.dispatch(state.id, { type: 'setMinutes', minutes: value }))
          if (file) upsertContest(file)
        }}
      />
    ))
  return (
    <button type="button" className="header-setting" disabled={finished} onClick={open}>
      <span>{t('party_settings_minutes')}</span>
      <strong>{minutes === null ? '–' : durationLabel(minutes)}</strong>
      {!finished && <Icon icon={faPen} />}
    </button>
  )
}
