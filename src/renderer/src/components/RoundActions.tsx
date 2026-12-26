import { faCircleCheck, faFlagCheckered, faShuffle } from '@fortawesome/free-solid-svg-icons'
import { canDrawNextRound, championOf, hasPools, isRotating, isRoundComplete, newSeed, type ContestState } from '@engine/index'
import { t } from '@shared/i18n'
import { upsertContest } from '../lib/contests'
import { useDialogs } from '../lib/dialogs'
import { teamLabel, turnLabel } from '../lib/format'
import { Icon } from './ui'
import { track } from '../lib/analytics'

/** Tirage du tour suivant et fin du concours, lancés par l'organisateur. */
export function useRoundActions(state: ContestState) {
  const dialogs = useDialogs()

  const drawNextRound = async () => {
    const file = dialogs.check(await window.pm.dispatch(state.id, { type: 'nextRound', seed: newSeed() }))
    if (!file) return
    track('round_drawn', { round: state.rounds.length + 1, teams: state.teams.length })
    upsertContest(file)
  }

  const finish = async () => {
    const confirmed = await dialogs.confirm('danger', t('stop_are_you_sure_title'), [t('stop_are_you_sure_message')])
    if (!confirmed) return
    const file = dialogs.check(await window.pm.dispatch(state.id, { type: 'finish' }))
    if (!file) return
    track('contest_finished', { rounds: state.rounds.length, teams: state.teams.length })
    upsertContest(file)
  }

  return { drawNextRound, finish }
}

/** Ce que propose la fin d'un tour : le texte, et le tirage suivant s'il y en a un. */
function nextStep(state: ContestState, last: number): { message: string; draw: string | null } {
  if (!hasPools(state.configuration)) {
    return {
      message: t(isRotating(state.configuration) ? 'scrum_round_complete_message' : 'round_complete_message'),
      draw: t('draw_next_round', { round: last + 1 })
    }
  }
  if (!canDrawNextRound(state)) {
    const [a, b] = [championOf(state, 'A'), championOf(state, 'B')]
    return {
      message: [
        a !== null ? t(state.configuration.consolation ? 'pools_champion_a' : 'pools_champion', { team: teamLabel(state, a) }) : '',
        state.configuration.consolation && b !== null ? t('pools_champion_b', { team: teamLabel(state, b) }) : ''
      ]
        .filter(Boolean)
        .join(' '),
      draw: null
    }
  }
  const step = Math.min(last, 4)
  return { message: t(`pools_after_${step}`), draw: t(`pools_draw_${step}`) }
}

/**
 * Tour terminé : rien n'est tiré d'avance. L'organisateur lance le tour suivant quand les équipes
 * sont prêtes, ou termine le concours avec autant de parties jouées pour chaque équipe.
 */
export function NextRoundPanel({ state }: { state: ContestState }) {
  const { drawNextRound, finish } = useRoundActions(state)
  const last = state.rounds.at(-1)
  if (!last || !isRoundComplete(state)) return null
  const turn = turnLabel(state, last.number)
  const next = nextStep(state, last.number)

  return (
    <section className="next-round card" aria-label={t('round_complete_title', { turn })}>
      <div className="next-round-text">
        <h3>
          <Icon icon={faCircleCheck} />
          {t('round_complete_title', { turn })}
        </h3>
        <p>{next.message}</p>
      </div>
      <div className="next-round-actions">
        {next.draw && (
          <button type="button" className="btn" onClick={() => void drawNextRound()}>
            <Icon icon={faShuffle} />
            {next.draw}
          </button>
        )}
        <button type="button" className={next.draw ? 'btn outline-secondary' : 'btn'} onClick={() => void finish()}>
          <Icon icon={faFlagCheckered} />
          {t('stop_contest')}
        </button>
      </div>
    </section>
  )
}
