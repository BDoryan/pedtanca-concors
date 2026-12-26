import {
  entersPlayers,
  entriesOf,
  findTeam,
  isRotating,
  isScrum,
  LABELS,
  scrumTeamSizes,
  type ContestConfiguration,
  type ContestState,
  type ContestStatus,
  type Party,
  type Team
} from '@engine/index'
import { t } from '@shared/i18n'

const STATUS_KEYS: Record<ContestStatus, string> = {
  WAITING: 'contest_state_waiting',
  READY: 'contest_state_ready',
  START: 'contest_state_start',
  FINISH: 'contest_state_finish'
}

export function statusLabel(status: ContestStatus): string {
  return t(STATUS_KEYS[status])
}

/** « Doublette », « Mêlée en doublette » ou « Mêlée tournante en doublette ». */
export function formationLabel(configuration: ContestConfiguration): string {
  const formation = t(LABELS.formation[configuration.formation][0])
  if (!isScrum(configuration)) return formation
  return t(isRotating(configuration) ? 'scrum_rotating_formation' : 'scrum_formation', { formation: formation.toLowerCase() })
}

const counted = (count: number, one: string, many: string): string => t(count > 1 ? many : one, { count })

export function teamsLabel(count: number): string {
  return counted(count, 'welcome_teams_one', 'welcome_teams_many')
}

/** Inscrits d'un concours : des équipes, ou des joueurs si les équipes ne sont pas encore tirées ou ne durent qu'un tour. */
export function entriesLabel(state: ContestState): string {
  const count = entriesOf(state).length
  return entersPlayers(state) ? counted(count, 'scrum_players_one', 'scrum_players_many') : teamsLabel(count)
}

/** Équipes que le tirage de la mêlée formera : « 4 doublettes et 2 triplettes ». */
export function scrumTeamsLabel(state: ContestState): string {
  const sizes = scrumTeamSizes(state.teams.length, state.configuration.formation)
  const doublets = sizes.filter((size) => size === 2).length
  const triplets = sizes.length - doublets
  return [
    ...(doublets > 0 ? [counted(doublets, 'scrum_doublets_one', 'scrum_doublets_many')] : []),
    ...(triplets > 0 ? [counted(triplets, 'scrum_triplets_one', 'scrum_triplets_many')] : [])
  ].join(t('scrum_and'))
}

/** Numéro affiché d'une équipe : le sien, ou celui qu'elle a dans son tour à la mêlée tournante. */
export function teamNumber(state: ContestState, teamId: number): number {
  return findTeam(state, teamId)?.number ?? teamId
}

export function teamLabel(state: ContestState, teamId: number): string {
  return t('team', { id: teamNumber(state, teamId) })
}

/** Nom d'un inscrit : « Équipe n°3 », ou le nom du joueur. */
export function entryLabel(state: ContestState, entry: Team): string {
  return entersPlayers(state) ? entry.players.join(', ') : teamLabel(state, entry.id)
}

export function playersOf(state: ContestState, teamId: number): string {
  return findTeam(state, teamId)?.players.join(', ') ?? ''
}

export type PartySide = 'winner' | 'loser' | null

export function sideOf(party: Party, teamId: number): PartySide {
  if (party.winner === null) return null
  return party.winner === teamId ? 'winner' : 'loser'
}

/** Durée lisible : « 42 min », « 1 h 05 ». */
export function formatMinutes(minutes: number): string {
  if (minutes < 1) return t('duration_under_minute')
  if (minutes < 60) return t('duration_minutes', { minutes: String(minutes) })
  return t('duration_hours', { hours: String(Math.floor(minutes / 60)), minutes: String(minutes % 60).padStart(2, '0') })
}

export function formatDifference(value: number): string {
  return value > 0 ? `+${value}` : String(value)
}
