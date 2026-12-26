import {
  computeTeamStats,
  displayedTeams,
  emptyStats,
  entersPlayers,
  findEntry,
  findTeam,
  hasWithdrawn,
  isRotating,
  partiesInProgress,
  playerRanking,
  pointsDifference,
  registersPlayers,
  teamRanking,
  type ContestState,
  type Party,
  type Stats,
  type Team
} from '@engine/index'
import { teamLabel } from './format'

/** Présentation des participants, dans la liste, sur l'écran public et à l'impression. */
export type Group = 'teams' | 'players'

/** Présentation proposée d'abord : les équipes, ou les joueurs quand les équipes ne durent pas. */
export function defaultGroup(state: ContestState): Group {
  return entersPlayers(state) ? 'players' : 'teams'
}

/** Équipes à montrer : aucune avant le tirage d'une mêlée, celles du dernier tour à la mêlée tournante. */
function teamsToShow(state: ContestState): Team[] {
  if (registersPlayers(state)) return []
  if (!isRotating(state.configuration)) return displayedTeams(state)
  const round = state.rounds.at(-1)?.number
  return state.teams.filter((team) => team.round === round)
}

export interface Participant {
  key: string
  /** Inscrit dont la fiche s'ouvre ; null pour une équipe qui ne dure qu'un tour. */
  entry: Team | null
  /** Équipe d'un seul tour (mêlée tournante), qui a sa propre fiche. */
  roundTeam?: Team
  number: number
  name: string
  detail: string
}

/** Lignes de la liste. Les joueurs d'équipes déjà formées sont rangés par ordre alphabétique. */
export function participants(state: ContestState, group: Group): Participant[] {
  if (group === 'teams') {
    const lasting = !isRotating(state.configuration)
    return teamsToShow(state).map((team) => ({
      key: `team-${team.id}`,
      entry: lasting ? team : null,
      ...(lasting ? {} : { roundTeam: team }),
      number: team.number ?? team.id,
      name: teamLabel(state, team.id),
      detail: team.players.join(', ')
    }))
  }
  if (entersPlayers(state)) {
    return displayedTeams(state).map((entry) => ({
      key: `player-${entry.id}`,
      entry,
      number: entry.id,
      name: entry.players.join(', '),
      detail: ''
    }))
  }
  return displayedTeams(state)
    .flatMap((team) =>
      team.players.map((player) => ({ key: `player-${player}`, entry: team, number: team.id, name: player, detail: teamLabel(state, team.id) }))
    )
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
}

export interface RankingRow {
  key: string
  position: number
  name: string
  detail: string
  withdrawn: boolean
  stats: Stats
}

/** Classement à afficher. À la mêlée tournante, « par équipe » ne porte que sur le dernier tour. */
export function rankingRows(state: ContestState, group: Group): RankingRow[] {
  if (group === 'players') {
    return playerRanking(state).map((rank) => {
      const entry = findEntry(state, rank.teamId)
      return {
        key: `${rank.teamId}-${rank.player}`,
        position: rank.position,
        name: rank.player,
        detail: entersPlayers(state) ? '' : teamLabel(state, rank.teamId),
        withdrawn: entry !== undefined && hasWithdrawn(entry),
        stats: rank.stats
      }
    })
  }
  const row = (team: Team, stats: Stats, position: number): RankingRow => ({
    key: String(team.id),
    position,
    name: teamLabel(state, team.id),
    detail: team.players.join(', '),
    withdrawn: hasWithdrawn(team),
    stats
  })
  if (registersPlayers(state)) return []
  if (!isRotating(state.configuration)) return teamRanking(state).map((rank) => row(rank.team, rank.stats, rank.position))
  const all = computeTeamStats(state)
  return teamsToShow(state)
    .map((team) => ({ team, stats: all.get(team.id) ?? emptyStats() }))
    .sort((a, b) => b.stats.wins - a.stats.wins || pointsDifference(b.stats) - pointsDifference(a.stats))
    .map(({ team, stats }, index) => row(team, stats, index + 1))
}

export interface PlayerParty {
  player: string
  team: number
  partners: string[]
  opponent: number
  party: Party
  number: number
}

/** Partie en cours de chaque joueur, par ordre alphabétique : chacun cherche son nom. */
export function playerParties(state: ContestState): PlayerParty[] {
  const numbers = new Map(state.rounds.at(-1)?.parties.map((party, index) => [party.id, index + 1]))
  return partiesInProgress(state)
    .flatMap((party) =>
      [party.teamA, party.teamB].flatMap((team) => {
        const players = findTeam(state, team)?.players ?? []
        return players.map((player) => ({
          player,
          team,
          partners: players.filter((other) => other !== player),
          opponent: team === party.teamA ? party.teamB : party.teamA,
          party,
          number: numbers.get(party.id) ?? 0
        }))
      })
    )
    .sort((a, b) => a.player.localeCompare(b.player, 'fr'))
}
