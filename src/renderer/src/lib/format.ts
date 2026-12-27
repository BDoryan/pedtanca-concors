import {
  concededPoints,
  entersPlayers,
  entriesOf,
  hasPools,
  knockoutSize,
  sectionsOf,
  findTeam,
  isRotating,
  isScrum,
  LABELS,
  scrumTeamSizes,
  winningPoints,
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

/** Un concours en une ligne, sans aucun nom : pour décrire un problème. */
export function contestSummary(state: ContestState): string {
  const { configuration } = state
  return [formationLabel(configuration), t(LABELS.course[configuration.course][0]), entriesLabel(state), stepLabel(state)].join(', ')
}

/** Où en est un concours : son tour, ou son état s'il n'a pas commencé ou s'il est terminé. */
export function stepLabel(state: ContestState): string {
  const { rounds, status } = state
  return status === 'START' && rounds.length > 0 ? turnLabel(state, rounds.length) : statusLabel(status)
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

type Section = ReturnType<typeof sectionsOf>[number]

const STAGE_KEYS = { OPENING: 'pools_opening', WINNERS: 'pools_winners', LOSERS: 'pools_losers', BARRAGE: 'pools_barrage' } as const
const KNOCKOUT_KEYS: Record<number, string> = { 0: 'knockout_framing', 2: 'knockout_2', 4: 'knockout_4', 8: 'knockout_8', 16: 'knockout_16', 32: 'knockout_32' }

/** Étape d'un groupe de parties : « Barrages », « Quarts de finale », « Concours B · Finale » ; vide sans poules. */
export function sectionLabel(state: ContestState, round: number, section: Pick<Section, 'stage' | 'bracket'>): string {
  if (section.stage) return t(STAGE_KEYS[section.stage])
  if (!section.bracket) return ''
  const size = knockoutSize(state, section.bracket, round)
  const key = KNOCKOUT_KEYS[size]
  const step = key ? t(key) : t('knockout_many', { count: size })
  return state.configuration.consolation ? t('knockout_bracket', { bracket: section.bracket, step }) : step
}

/** Nom d'un tour : « Tour numéro 2 », « Poules, tour 2 », « Demi-finales ». */
export function turnLabel(state: ContestState, number: number): string {
  if (!hasPools(state.configuration)) return t('turn', { round: number })
  if (number <= 3) return t(number === 3 ? 'pools_barrage' : 'pools_turn', { round: number })
  const round = state.rounds.find((entry) => entry.number === number)
  const [only, ...others] = round ? sectionsOf(round) : []
  return only && others.length === 0 ? sectionLabel(state, number, only) : t('knockout_turn', { round: number - 3 })
}

/** Où se joue une partie : « Poule 2 », « Concours B · Finale » ; vide sans poules. */
export function partyPlace(state: ContestState, party: Party): string {
  return party.pool ? t('pool', { number: party.pool }) : sectionLabel(state, party.round, party)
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

/** Score d'une victoire d'office, pour les textes : « 13 à 6 ». */
export function awardedScore(state: ContestState): { win: number; lose: number } {
  return { win: winningPoints(state.configuration), lose: concededPoints(state.configuration) }
}

/** « En 13 points, sans limite de temps », « En 11 points, 1 h au plus ». */
export function partySettingsLabel(configuration: ContestConfiguration): string {
  const { minutes } = configuration
  const points = winningPoints(configuration)
  return minutes === undefined ? t('party_settings_free', { points }) : t('party_settings_timed', { points, duration: durationLabel(minutes) })
}

/** Durée limite : « 45 min », « 1 h », « 1 h 15 ». */
export function durationLabel(minutes: number): string {
  return minutes % 60 === 0 ? t('duration_full_hours', { hours: minutes / 60 }) : formatMinutes(minutes)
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
