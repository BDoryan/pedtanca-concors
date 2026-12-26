import { concededPoints, winningPoints } from './configuration'
import { finishedPartiesOf, isEditable } from './contest'
import { findEntry, teamsOfEntry } from './scrum'
import type { ContestState, Party } from './types'

/** Un tour vu par une équipe, ou par un joueur de mêlée tournante : sa partie jouée, son exemption, ou son absence si elle est arrivée en retard. */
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
  /** Équipe de l'inscrit pendant ce tour ; absente pour un tour manqué. */
  team?: number
}

/** Résultats d'un inscrit, du plus récent au plus ancien : leur somme donne ses chiffres au classement. */
export function teamResults(state: ContestState, entryId: number): TeamResult[] {
  if (isEditable(state.status)) return []
  const joined = findEntry(state, entryId)?.joinedRound ?? 1
  const teams = new Set(teamsOfEntry(state, entryId).map((team) => team.id))
  const [win, conceded] = [winningPoints(state.configuration), concededPoints(state.configuration)]
  const played = finishedPartiesOf(state, entryId).map(({ party, number }): TeamResult => {
    const isA = teams.has(party.teamA)
    return {
      kind: 'party',
      round: party.round,
      won: party.winner === (isA ? party.teamA : party.teamB),
      points: (isA ? party.pointsA : party.pointsB) ?? 0,
      opponentPoints: (isA ? party.pointsB : party.pointsA) ?? 0,
      party,
      number,
      opponent: isA ? party.teamB : party.teamA,
      team: isA ? party.teamA : party.teamB
    }
  })
  const others = state.rounds.flatMap((round): TeamResult[] => {
    if (round.number < joined) {
      return [{ kind: 'missed', round: round.number, won: false, points: conceded, opponentPoints: win }]
    }
    if (round.bye === null || !teams.has(round.bye)) return []
    return [
      { kind: 'bye', round: round.number, won: true, points: win, opponentPoints: conceded, team: round.bye }
    ]
  })
  return [...played, ...others].sort((a, b) => b.round - a.round)
}
