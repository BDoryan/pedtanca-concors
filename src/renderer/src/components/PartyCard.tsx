import { useEffect, useState } from 'react'
import { isWaitingForTerrain, isWinnerLocked, newSeed, partyMinutes, winningPoints, type ContestState, type Party } from '@engine/index'
import { faCircleInfo, faHourglassHalf, faLocationDot, faPen, faStopwatch, faTrophy } from '@fortawesome/free-solid-svg-icons'
import { t } from '@shared/i18n'
import { upsertContest } from '../lib/contests'
import { DialogFrame, useDialogs } from '../lib/dialogs'
import { formatMinutes, partyPlace, playersOf, sideOf, teamLabel, teamNumber } from '../lib/format'
import { Icon } from './ui'

interface ScoreDialogProps {
  state: ContestState
  party: Party
  winner: number
  /** Correction d'un résultat déjà enregistré : on peut aussi changer l'équipe gagnante. */
  correction?: boolean
  close: () => void
  onScore: (result: { winner: number; loserScore: number; winnerScore?: number }) => void
}

interface ScoreSideProps {
  state: ContestState
  teamId: number
  winner: boolean
  points: number | null
  /** L'équipe gagnante ne peut plus changer : le tour suivant est tiré à partir d'elle. */
  locked: boolean
  onSelect: () => void
}

/**
 * Une équipe dans la saisie du score : gagnante ou perdante (score en cours de choix).
 * Un clic la désigne gagnante, comme sur la carte de la partie.
 */
function ScoreSide({ state, teamId, winner, points, locked, onSelect }: ScoreSideProps) {
  return (
    <button
      type="button"
      className={`score-side ${winner ? 'winner' : 'loser'}`}
      aria-pressed={winner}
      disabled={locked}
      onClick={onSelect}
    >
      <span className="score-side-label">
        {winner && <Icon icon={faTrophy} />}
        {t(winner ? 'score_winner' : 'score_loser')}
      </span>
      <span className="score-side-team">
        <span className="score-side-body">
          <span className="score-side-name">{teamLabel(state, teamId)}</span>
          <span className="score-side-players">{playersOf(state, teamId)}</span>
        </span>
        <span className={`score-side-points${points === null ? ' pending' : ''}`}>{points ?? '?'}</span>
      </span>
    </button>
  )
}

/**
 * Saisie du résultat : les deux équipes face à face, à la même place que sur la carte, la gagnante
 * avec ses points, puis un clic sur le score de la perdante. Le score survolé s'affiche aussitôt en face.
 * Quand les parties ont une durée limite, on peut aussi choisir les points de la gagnante.
 */
function ScoreDialog({ state, party, winner: initialWinner, correction = false, close, onScore }: ScoreDialogProps) {
  const [winner, setWinner] = useState(initialWinner)
  const [preview, setPreview] = useState<number | null>(null)
  // Points déjà enregistrés pour l'équipe perdante, à corriger.
  const recorded = correction && winner === party.winner ? (winner === party.teamA ? party.pointsB : party.pointsA) : null
  const locked = correction && isWinnerLocked(state, party)
  const target = winningPoints(state.configuration)
  const timed = state.configuration.minutes !== undefined
  const [winnerScore, setWinnerScore] = useState(
    (correction ? (initialWinner === party.teamA ? party.pointsA : party.pointsB) : null) ?? target
  )
  const loser = party.teamA === winner ? party.teamB : party.teamA
  const scores = Array.from({ length: target }, (_, score) => score)
  // Au-delà de 13 points, deux lignes : les cases restent assez larges pour être lues et cliquées.
  const columns = target > 13 ? Math.ceil(target / 2) : target
  const side = (teamId: number) => (
    <ScoreSide
      state={state}
      teamId={teamId}
      winner={teamId === winner}
      points={teamId === winner ? winnerScore : (preview ?? recorded)}
      locked={locked}
      onSelect={() => setWinner(teamId)}
    />
  )
  return (
    <DialogFrame
      type="primary"
      icon={faTrophy}
      title={t(correction ? 'score_correct_title' : 'score_dialog_title')}
      buttons={[{ label: t('cancel'), style: 'flat' }]}
      onButton={close}
      onDismiss={close}
      wide
    >
      <p className="score-question first">{t(locked ? 'score_winner_locked' : 'score_winner_question')}</p>
      <div className="score-summary" role="group" aria-label={t('score_winner_question')}>
        {side(party.teamA)}
        <span className="score-versus">{t('versus')}</span>
        {side(party.teamB)}
      </div>
      {timed && (
        <>
          <p className="score-question" id="winner-points">
            {t('score_question', { id: teamNumber(state, winner) })}
          </p>
          <div
            className="score-grid small"
            role="group"
            aria-labelledby="winner-points"
            style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
          >
            {scores.map((score) => (
              <button
                key={score}
                type="button"
                className={`score-button${score + 1 === winnerScore ? ' chosen' : ''}`}
                aria-pressed={score + 1 === winnerScore}
                onClick={() => setWinnerScore(score + 1)}
              >
                {score + 1}
              </button>
            ))}
          </div>
        </>
      )}
      <p className="score-question" id="loser-points">
        {t('score_question', { id: teamNumber(state, loser) })}
      </p>
      <div
        className="score-grid"
        role="group"
        aria-labelledby="loser-points"
        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        onMouseLeave={() => setPreview(null)}
      >
        {scores.map((score) => (
          <button
            key={score}
            type="button"
            className={`score-button${score === recorded ? ' current' : ''}`}
            disabled={score >= winnerScore}
            onMouseEnter={() => setPreview(score)}
            onFocus={(event) => {
              if (event.currentTarget.matches(':focus-visible')) setPreview(score)
            }}
            onClick={() => {
              close()
              onScore({ winner, loserScore: score, ...(winnerScore === target ? {} : { winnerScore }) })
            }}
          >
            {score}
          </button>
        ))}
      </div>
      <p className="score-note">
        <Icon icon={faCircleInfo} />
        {t(locked ? 'score_locked_note' : correction ? 'score_correct_note' : 'score_undo_note')}
      </p>
    </DialogFrame>
  )
}

/** Ouvre la correction d'une partie terminée. */
export function useCorrection(state: ContestState): (party: Party) => void {
  const dialogs = useDialogs()
  return (party) => {
    const recordedWinner = party.winner
    if (recordedWinner === null) return
    const [recordedPoints, recordedScore] = recordedWinner === party.teamA ? [party.pointsA, party.pointsB] : [party.pointsB, party.pointsA]
    const target = winningPoints(state.configuration)
    dialogs.open((close) => (
      <ScoreDialog
        state={state}
        party={party}
        winner={recordedWinner}
        correction
        close={close}
        onScore={async (result) => {
          const same = result.winner === recordedWinner && result.loserScore === recordedScore
          if (same && (result.winnerScore ?? target) === recordedPoints) return
          const file = dialogs.check(
            await window.pm.dispatch(state.id, { type: 'correctResult', partyId: party.id, ...result })
          )
          if (file) upsertContest(file)
        }}
      />
    ))
  }
}

interface PartyCardProps {
  state: ContestState
  party: Party
  number: number
  showPlayers: boolean
  /** Affichage en ligne (page des équipes) : « Partie N · équipe · contre · équipe ». */
  inline?: boolean
}

/**
 * Une partie : en carte sur le tableau (équipe A en haut, équipe B en bas), ou en ligne sur la page
 * des équipes. Tant que la partie est en cours, un clic sur une équipe la désigne gagnante et ouvre
 * la saisie du score du perdant, comme le clic sur un triangle de la case de l'ancienne version.
 */
export function PartyCard({ state, party, number, showPlayers, inline = false }: PartyCardProps) {
  const dialogs = useDialogs()
  const playable = state.status === 'START' && party.winner === null

  const chooseWinner = (clicked: number) => {
    dialogs.open((close) => (
      <ScoreDialog
        state={state}
        party={party}
        winner={clicked}
        close={close}
        // L'équipe gagnante est celle de la fenêtre : on a pu y changer d'avis après le clic sur la carte.
        onScore={async (score) => {
          const result = await window.pm.dispatch(state.id, {
            type: 'setResult',
            partyId: party.id,
            ...score,
            seed: newSeed()
          })
          const file = dialogs.check(result)
          if (file) upsertContest(file)
        }}
      />
    ))
  }

  const finished = party.winner !== null

  const correct = useCorrection(state)

  const correctButton = finished && (
    <button
      type="button"
      className="party-correct"
      title={t('score_correct')}
      aria-label={t('score_correct_label', { number, round: party.round })}
      onClick={() => correct(party)}
    >
      <Icon icon={faPen} />
    </button>
  )

  /** Une équipe : son nom et ses joueurs à gauche, ses points à droite dans une case à part. */
  const row = (teamId: number, score: number | null) => {
    const side = sideOf(party, teamId)
    const players = playersOf(state, teamId)
    const content = (
      <>
        <span className="party-team-body">
          <span className="party-team-name">
            {side === 'winner' && <Icon icon={faTrophy} />}
            {teamLabel(state, teamId)}
          </span>
          {showPlayers && players && <span className="party-team-players">{players}</span>}
        </span>
        {score !== null && (
          <span className="party-points">
            {score}
            <span className="sr-only"> {t('points')}</span>
          </span>
        )}
      </>
    )
    const className = `party-team${side ? ` ${side}` : ''}`
    return playable ? (
      <button type="button" className={className} onClick={() => chooseWinner(teamId)}>
        {content}
      </button>
    ) : (
      // Même geste que la saisie : un clic sur le résultat le corrige. Au clavier, le crayon fait la même chose.
      <div className={className} onClick={finished ? () => correct(party) : undefined}>
        {content}
      </div>
    )
  }

  const place = party.pool ? partyPlace(state, party) : ''
  const label = `${t('party_number', { number })}${place && `, ${place}`} : ${teamLabel(state, party.teamA)} ${t('versus')} ${teamLabel(state, party.teamB)}`
  const separator = <span className="party-versus">{t('versus')}</span>

  if (inline) {
    return (
      <article className="party-row card" aria-label={label}>
        <span className="party-row-number">
          {t('party_number', { number })}
          <PartyMeta state={state} party={party} place={place} />
        </span>
        {row(party.teamA, party.pointsA)}
        {separator}
        {row(party.teamB, party.pointsB)}
      </article>
    )
  }

  return (
    <article className={`party-card card${finished ? ' finished' : ''}`} aria-label={label}>
      <header className="party-head">
        <span className="party-title">{t('party_number', { number })}</span>
        <PartyMeta state={state} party={party} place={place} />
      </header>
      {row(party.teamA, party.pointsA)}
      {separator}
      {row(party.teamB, party.pointsB)}
      {correctButton}
    </article>
  )
}

/** Précisions d'une partie, sur une ligne discrète sous son titre : poule ou étape, terrain, durée. */
export function PartyMeta({ state, party, place = '' }: { state: ContestState; party: Party; place?: string }) {
  return (
    <span className="party-meta">
      {place && <span className="party-place">{place}</span>}
      <TerrainBadge party={party} />
      <PartyTime state={state} party={party} />
    </span>
  )
}

/** Terrain de la partie, ou « En attente » tant qu'aucun terrain n'est libre. */
function TerrainBadge({ party }: { party: Party }) {
  if (party.terrain !== null) {
    return (
      <span className="terrain-badge">
        <Icon icon={faLocationDot} />
        {t('terrain', { number: party.terrain })}
      </span>
    )
  }
  if (!isWaitingForTerrain(party)) return null
  return (
    <span className="terrain-badge waiting" title={t('terrain_waiting')}>
      <Icon icon={faHourglassHalf} />
      {t('terrain_waiting_short')}
    </span>
  )
}

/** Minutes écoulées, recalculées à chaque affichage et toutes les 30 secondes tant que la partie se joue. */
function useMinutes(party: Party): number | null {
  const running = party.winner === null && party.drawnAt !== null
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => setTick((tick) => tick + 1), 30_000)
    return () => clearInterval(timer)
  }, [running])
  return partyMinutes(party, new Date())
}

/**
 * Durée de la partie, en cours ou finale. Le résultat affiché sur la carte suffit à distinguer les deux ;
 * le texte complet est lu par les lecteurs d'écran. Avec une durée limite, c'est le temps qui reste.
 */
export function PartyTime({ state, party }: { state: ContestState; party: Party }) {
  const minutes = useMinutes(party)
  if (isWaitingForTerrain(party) || minutes === null) return null
  const running = party.winner === null
  const limit = state.configuration.minutes
  if (running && limit !== undefined) {
    const over = minutes >= limit
    return (
      <span className={`party-time${over ? ' over' : ''}`}>
        <Icon icon={faStopwatch} />
        {over ? t('time_over') : t('time_left', { duration: formatMinutes(limit - minutes) })}
      </span>
    )
  }
  const duration = formatMinutes(minutes)
  const label = t(running ? 'party_running_for' : 'party_duration', { duration })
  return (
    <span className="party-time" title={label} aria-label={label}>
      <Icon icon={faStopwatch} />
      {duration}
    </span>
  )
}
