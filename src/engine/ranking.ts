import { progressOf } from './pools'
import { teamsOfEntry } from './scrum'
import type { ContestState, Stats, Team } from './types'

/** Score d'une partie gagnée, et score d'une exemption (13 à 6), comme dans l'ancienne version. */
export const WINNER_POINTS = 13
export const BYE_POINTS_CONCEDED = 6

export function emptyStats(): Stats {
  return {
    wins: 0,
    losses: 0,
    pointsScored: 0,
    pointsConceded: 0,
    partiesPlayed: 0,
    coursePoints: 0,
    byes: 0
  }
}

export function pointsDifference(stats: Stats): number {
  return stats.pointsScored - stats.pointsConceded
}

/** Statistiques de chaque équipe, calculées à partir des tours joués. */
export function computeTeamStats(state: ContestState): Map<number, Stats> {
  const stats = new Map<number, Stats>()
  for (const team of state.teams) stats.set(team.id, emptyStats())
  const get = (id: number): Stats => {
    let s = stats.get(id)
    if (!s) {
      s = emptyStats()
      stats.set(id, s)
    }
    return s
  }

  for (const round of state.rounds) {
    // Équipe arrivée en retard : chaque tour manqué est perdu 6 à 13, l'inverse d'une exemption.
    for (const team of state.teams) {
      if (team.joinedRound === undefined || round.number >= team.joinedRound) continue
      const s = get(team.id)
      s.losses++
      s.coursePoints++
      s.pointsScored += BYE_POINTS_CONCEDED
      s.pointsConceded += WINNER_POINTS
    }
    if (round.bye !== null) {
      const s = get(round.bye)
      s.wins++
      s.byes++
      s.coursePoints++
      s.pointsScored += WINNER_POINTS
      s.pointsConceded += BYE_POINTS_CONCEDED
    }
    for (const party of round.parties) {
      if (party.winner === null || party.pointsA === null || party.pointsB === null) continue
      const a = get(party.teamA)
      const b = get(party.teamB)
      a.partiesPlayed++
      b.partiesPlayed++
      a.coursePoints++
      b.coursePoints++
      a.pointsScored += party.pointsA
      a.pointsConceded += party.pointsB
      b.pointsScored += party.pointsB
      b.pointsConceded += party.pointsA
      if (party.winner === party.teamA) {
        a.wins++
        b.losses++
      } else {
        b.wins++
        a.losses++
      }
    }
  }
  return stats
}

/** Chiffres de chaque joueur d'une mêlée tournante : la somme de ses équipes, et ses tours manqués. */
function computeEntrantStats(state: ContestState): Map<number, Stats> {
  const teamStats = computeTeamStats(state)
  return new Map(
    state.entrants.map((entrant) => {
      const total = emptyStats()
      for (const team of teamsOfEntry(state, entrant.id)) {
        const stats = teamStats.get(team.id) ?? emptyStats()
        for (const key of Object.keys(total) as (keyof Stats)[]) total[key] += stats[key]
      }
      const missed = state.rounds.filter((round) => entrant.joinedRound !== undefined && round.number < entrant.joinedRound).length
      total.losses += missed
      total.coursePoints += missed
      total.pointsScored += missed * BYE_POINTS_CONCEDED
      total.pointsConceded += missed * WINNER_POINTS
      return [entrant.id, total]
    })
  )
}

/** Ordre du classement : points de parcours, puis victoires, puis différence de points. */
export function compareStats(a: Stats, b: Stats): number {
  return (
    b.coursePoints - a.coursePoints ||
    b.wins - a.wins ||
    pointsDifference(b) - pointsDifference(a)
  )
}

/** Ordre de référence pour départager les égalités : tirage du démarrage, sinon inscription. */
function baseOrder(state: ContestState): Team[] {
  const entries = state.entrants.length > 0 ? state.entrants : state.teams
  if (state.startOrder.length === 0) return entries
  const byId = new Map(entries.map((team) => [team.id, team]))
  return state.startOrder.map((id) => byId.get(id)).filter((team): team is Team => team !== undefined)
}

/**
 * Ordre du classement d'un concours. Avec des poules, le parcours en phase finale passe d'abord, puis les
 * victoires : les équipes ne jouent pas toutes le même nombre de parties.
 */
function rankingOrder(state: ContestState): (a: { id: number; stats: Stats }, b: { id: number; stats: Stats }) => number {
  if (state.pools.length === 0) return (a, b) => compareStats(a.stats, b.stats)
  const progress = progressOf(state)
  return (a, b) => {
    const [x, y] = [progress.get(a.id), progress.get(b.id)]
    return (
      (x && y ? x.group - y.group || y.reached - x.reached : 0) ||
      b.stats.wins - a.stats.wins ||
      a.stats.losses - b.stats.losses ||
      pointsDifference(b.stats) - pointsDifference(a.stats)
    )
  }
}

export interface TeamRank {
  position: number
  team: Team
  stats: Stats
}

/** Classement des inscrits : les équipes, ou les joueurs d'une mêlée tournante. */
export function teamRanking(state: ContestState): TeamRank[] {
  const stats = state.entrants.length > 0 ? computeEntrantStats(state) : computeTeamStats(state)
  const order = rankingOrder(state)
  const ordered = baseOrder(state)
    .map((team, index) => ({ team, id: team.id, index, stats: stats.get(team.id) ?? emptyStats() }))
    .sort((x, y) => order(x, y) || x.index - y.index)
  return ordered.map((entry, i) => ({ position: i + 1, team: entry.team, stats: entry.stats }))
}

export interface PlayerRank {
  position: number
  player: string
  teamId: number
  stats: Stats
}

/** Classement par joueurs : chaque joueur reprend les résultats de son équipe. */
export function playerRanking(state: ContestState): PlayerRank[] {
  const stats = state.entrants.length > 0 ? computeEntrantStats(state) : computeTeamStats(state)
  const order = rankingOrder(state)
  const ordered = baseOrder(state)
    .flatMap((team) => team.players.map((player) => ({ player, team })))
    .map((entry, index) => ({ ...entry, id: entry.team.id, index, stats: stats.get(entry.team.id) ?? emptyStats() }))
    .sort((x, y) => order(x, y) || x.index - y.index)
  return ordered.map((entry, i) => ({
    position: i + 1,
    player: entry.player,
    teamId: entry.team.id,
    stats: entry.stats
  }))
}
