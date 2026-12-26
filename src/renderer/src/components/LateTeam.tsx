import { useState } from 'react'
import { faUserClock } from '@fortawesome/free-solid-svg-icons'
import { entersPlayers, entrySize, lateTeamOpponent, replay, type ContestState } from '@engine/index'
import { t } from '@shared/i18n'
import { upsertContest } from '../lib/contests'
import { DialogFrame, useDialogs } from '../lib/dialogs'
import { awardedScore } from '../lib/format'
import { Icon } from './ui'

interface LateTeamDialogProps {
  state: ContestState
  /** Ferme le formulaire si l'équipe est inscrite ; sinon il reste ouvert pour être corrigé. */
  onSubmit: (players: string[], playNow: boolean) => Promise<void>
  close: () => void
}

/** Équipe (ou joueur de mêlée tournante) arrivée après le démarrage : ses joueurs, puis quand elle commence si une équipe est exemptée. */
function LateTeamDialog({ state, onSubmit, close }: LateTeamDialogProps) {
  const single = entersPlayers(state)
  const size = entrySize(state)
  const opponent = lateTeamOpponent(state)
  const [players, setPlayers] = useState<string[]>(() => Array.from({ length: size }, () => ''))
  return (
    <DialogFrame
      type="primary"
      icon={faUserClock}
      title={t(single ? 'scrum_late_title' : 'late_team_title')}
      messages={[opponent === null ? t(single ? 'scrum_late_message' : 'late_team_message', awardedScore(state)) : t('late_team_message_opponent', { id: opponent, ...awardedScore(state) })]}
      buttons={[
        { label: t('cancel'), style: 'flat' },
        ...(opponent === null
          ? [{ label: t(single ? 'scrum_add_player' : 'contest_add_team'), style: 'success' as const }]
          : [
              { label: t('late_team_next_round'), style: 'flat' as const },
              { label: t('late_team_play_now'), style: 'success' as const }
            ])
      ]}
      onDismiss={close}
      onButton={(index) => {
        if (index === 0) close()
        else void onSubmit(players, index === 2)
      }}
    >
      <div className="late-team-fields">
        {players.map((name, index) => (
          <div key={index} className="field">
            <label className="form-label" htmlFor={`late-player-${index}`}>
              {single ? t('scrum_player_name') : t('player_number', { number: index + 1 })}
            </label>
            <input
              id={`late-player-${index}`}
              className="form-control lg"
              maxLength={100}
              autoComplete="off"
              value={name}
              onChange={(event) =>
                setPlayers((current) => current.map((value, i) => (i === index ? event.target.value : value)))
              }
            />
          </div>
        ))}
      </div>
    </DialogFrame>
  )
}

/** Bouton « Équipe en retard » ou « Joueur en retard », sous la recherche, tant que le concours est en cours. */
export function LateTeamButton({ state }: { state: ContestState }) {
  const dialogs = useDialogs()
  const single = entersPlayers(state)
  const errorTitle = t(single ? 'scrum_add_player_error' : 'contest_add_team_error')
  const open = () =>
    dialogs.open((close) => (
      <LateTeamDialog
        state={state}
        close={close}
        onSubmit={async (players, playNow) => {
          const entered = players.map((name) => name.trim()).filter((name) => name.length > 0)
          if (entered.length === 0) {
            void dialogs.message('danger', errorTitle, [t('complete_form')])
            return
          }
          const result = await window.pm.dispatch(state.id, { type: 'addLateTeam', players: entered, playNow })
          const file = dialogs.check(result, errorTitle)
          if (!file) return
          close()
          upsertContest(file)
          if (single) {
            void dialogs.message('success', t('contest_add_team_success_title'), [t('scrum_late_done', { name: entered.join(', ') })])
            return
          }
          const id = replay(file).teams.at(-1)?.id ?? state.nextTeamId
          void dialogs.message('success', t('contest_add_team_success_title'), [
            t('contest_add_team_success_message', { players: entered.join(', '), id })
          ])
        }}
      />
    ))
  return (
    <button type="button" className="btn outline-secondary block" onClick={open}>
      <Icon icon={faUserClock} />
      {t(single ? 'scrum_late_button' : 'late_team_button')}
    </button>
  )
}
