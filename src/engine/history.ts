import { finishedPartiesOf, findTeam, isEditable } from './contest'
import { BYE_POINTS_CONCEDED, WINNER_POINTS } from './ranking'
import type { ContestState, Party } from './types'

/** Un tour vu par une équipe : sa partie jouée, son exemption, ou son absence si elle est arrivée en retard. */
export interface TeamResult {
  kind: 'party' | 'bye' | 'missed'
  round: number
  won: boolean
  points: number
  opponentPoints: number
  /** Partie jouée, son numéro dans le tour et l'adversaire ; absents pour une exemption ou un tour manqué. */
  party?: Party
  number?: number
  opponent?: number
}

/** Résultats d'une équipe, du plus récent au plus ancien : leur somme donne ses chiffres au classement. */
export function teamResults(state: ContestState, teamId: number): TeamResult[] {
  if (isEditable(state.status)) return []
  const joined = findTeam(state, teamId)?.joinedRound ?? 1
  const played = finishedPartiesOf(state, teamId).map(({ party, number }): TeamResult => {
    const isA = party.teamA === teamId
    return {
      kind: 'party',
      round: party.round,
      won: party.winner === teamId,
      points: (isA ? party.pointsA : party.pointsB) ?? 0,
      opponentPoints: (isA ? party.pointsB : party.pointsA) ?? 0,
      party,
      number,
      opponent: isA ? party.teamB : party.teamA
    }
  })
  const others = state.rounds.flatMap((round): TeamResult[] => {
    if (round.number < joined) {
      return [{ kind: 'missed', round: round.number, won: false, points: BYE_POINTS_CONCEDED, opponentPoints: WINNER_POINTS }]
    }
    if (round.bye !== teamId) return []
    return [{ kind: 'bye', round: round.number, won: true, points: WINNER_POINTS, opponentPoints: BYE_POINTS_CONCEDED }]
  })
  return [...played, ...others].sort((a, b) => b.round - a.round)
}
