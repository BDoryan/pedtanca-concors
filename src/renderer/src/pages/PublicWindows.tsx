import { useEffect, useRef, useState } from 'react'
import { isWaitingForTerrain, partiesInProgress, type ContestState, type Party } from '@engine/index'
import { t } from '@shared/i18n'
import { Num } from '../components/ui'
import { PartyTime } from '../components/PartyCard'
import { RankingTable } from '../components/RankingTable'
import { useContest } from '../lib/contests'
import { playerParties, type Group, type PlayerParty } from '../lib/groups'
import { partyPlace, playersOf, teamLabel, teamNumber, turnLabel } from '../lib/format'

const SCROLL_SPEED = 40 // pixels par seconde
const PAUSE_MS = 3000

/**
 * Défilement automatique de haut en bas puis de bas en haut quand le contenu dépasse l'écran,
 * comme sur les écrans publics de l'ancienne version.
 */
function useAutoScroll(ref: React.RefObject<HTMLDivElement | null>): void {
  useEffect(() => {
    const element = ref.current
    if (!element) return
    let direction = 1
    let pausedUntil = performance.now() + PAUSE_MS
    let last = performance.now()
    let position = 0
    let frame = 0
    const tick = (now: number) => {
      const elapsed = now - last
      last = now
      const max = element.scrollHeight - element.clientHeight
      if (max <= 0) {
        position = 0
        element.scrollTop = 0
      } else if (now >= pausedUntil) {
        position = Math.min(max, Math.max(0, position + (direction * SCROLL_SPEED * elapsed) / 1000))
        element.scrollTop = position
        if (position >= max || position <= 0) {
          direction = position >= max ? -1 : 1
          pausedUntil = now + PAUSE_MS
        }
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [ref])
}

function Clock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 10_000)
    return () => clearInterval(timer)
  }, [])
  return <span className="clock">{now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
}

function PublicHeader({ state, subtitle }: { state: ContestState | undefined; subtitle: string }) {
  const round = state?.rounds.at(-1)?.number
  return (
    <header className="public-header">
      <div>
        <h1>{state?.name}</h1>
        <div className="public-subtitle">
          {subtitle}
          {round !== undefined && state?.status === 'START' && ` · ${turnLabel(state, round)}`}
        </div>
      </div>
      <Clock />
    </header>
  )
}

function Confrontation({ state, party }: { state: ContestState; party: Party }) {
  const { teamA, teamB } = party
  const place = partyPlace(state, party)
  const side = (id: number) => (
    <div className="side">
      <Num value={teamNumber(state, id)} size={68} />
      <div>
        <div className="team-id">{teamLabel(state, id)}</div>
        <div className="team-players">{playersOf(state, id)}</div>
      </div>
    </div>
  )
  return (
    <div className={`confrontation${isWaitingForTerrain(party) ? ' waiting' : ''}`}>
      {party.terrain !== null && <div className="confrontation-terrain">{t('terrain', { number: party.terrain })}</div>}
      {isWaitingForTerrain(party) && <div className="confrontation-terrain waiting">{t('terrain_waiting')}</div>}
      {place && <div className="confrontation-place">{place}</div>}
      {state.configuration.minutes !== undefined && (
        <div className="confrontation-place">
          <PartyTime state={state} party={party} />
        </div>
      )}
      {side(teamA)}
      <div className="versus">{t('versus')}</div>
      {side(teamB)}
    </div>
  )
}

/** Un joueur et sa partie : son nom en grand, où il joue, avec qui et contre qui. */
function PlayerLine({ state, line }: { state: ContestState; line: PlayerParty }) {
  const { party } = line
  const terrain = party.terrain !== null ? t('terrain', { number: party.terrain }) : isWaitingForTerrain(party) ? t('terrain_waiting') : ''
  return (
    <li className="player-line">
      <div className="player-line-head">
        <span className="player-line-name">{line.player}</span>
        <span className="player-line-place">
          {[terrain, t('party_number', { number: line.number })].filter(Boolean).join(' · ')}
        </span>
      </div>
      <p>
        {teamLabel(state, line.team)}
        {line.partners.length > 0 && `, ${t('scrum_with', { players: line.partners.join(', ') })}`}
      </p>
      <p>
        {t('versus')} {teamLabel(state, line.opponent)} : {playersOf(state, line.opponent)}
      </p>
      {state.configuration.minutes !== undefined && !isWaitingForTerrain(party) && (
        <p>
          <PartyTime state={state} party={party} />
        </p>
      )}
    </li>
  )
}

/** Écran public des parties lancées (ContestPartiesWindow), lisible de loin, par équipe ou par joueur. */
export function PublicPartiesWindow({ contestId, group }: { contestId: string; group: Group }) {
  const { state } = useContest(contestId)
  const ref = useRef<HTMLDivElement>(null)
  useAutoScroll(ref)
  const parties = state ? partiesInProgress(state) : []
  return (
    <div className="public-window">
      <PublicHeader state={state} subtitle={t('public_parties_title')} />
      <div className="scroll-area" ref={ref}>
        {parties.length === 0 ? (
          <div className="empty">{state?.status === 'START' ? t('public_waiting_draw') : t('no_parties_in_progress')}</div>
        ) : state && group === 'players' ? (
          <ul className="player-lines">
            {playerParties(state).map((line) => (
              <PlayerLine key={line.player} state={state} line={line} />
            ))}
          </ul>
        ) : (
          <div className="confrontations">
            {state &&
              parties.map((party) => <Confrontation key={party.id} state={state} party={party} />)}
          </div>
        )}
      </div>
    </div>
  )
}

/** Écran public du classement (ContestRankingWindow). */
export function PublicRankingWindow({ contestId, group }: { contestId: string; group: Group }) {
  const { state } = useContest(contestId)
  const ref = useRef<HTMLDivElement>(null)
  useAutoScroll(ref)
  return (
    <div className="public-window">
      <PublicHeader state={state} subtitle={t(group === 'teams' ? 'print_ranking_per_teams' : 'print_ranking_per_players')} />
      <div className="scroll-area" ref={ref}>
        {state && (
          <div className="ranking-card card">
            <RankingTable state={state} group={group} big />
          </div>
        )}
      </div>
    </div>
  )
}
