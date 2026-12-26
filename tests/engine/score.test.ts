import { describe, expect, it } from 'vitest'
import { ContestError, createContestFile, DEFAULT_CONFIGURATION, replay, teamRanking, teamResults, type ContestAction, type ContestConfiguration } from '../../src/engine'
import { contestFileSchema } from '../../src/shared/schema'
import { apply, NOW, withTeams } from './helpers'

const start = (count: number, configuration: Partial<ContestConfiguration>) =>
  apply(withTeams(count, configuration), { type: 'start', seed: 3 })

const errorKey = (run: () => unknown): string | null => {
  try {
    run()
    return null
  } catch (error) {
    return error instanceof ContestError ? error.key : String(error)
  }
}

describe('score à atteindre et durée limite', () => {
  it('joue en 11 points : exemption 11 à 5 et score du perdant de 0 à 10', () => {
    const file = start(5, { points: 11 })
    const state = replay(file)
    const round = state.rounds[0]!
    expect(teamRanking(state).find((rank) => rank.team.id === round.bye)?.stats).toMatchObject({ pointsScored: 11, pointsConceded: 5 })
    expect(teamResults(state, round.bye!)[0]).toMatchObject({ kind: 'bye', points: 11, opponentPoints: 5 })
    const party = round.parties[0]!
    const result: ContestAction = { type: 'setResult', partyId: party.id, winner: party.teamA, loserScore: 10, seed: 1 }
    expect(replay(apply(file, result)).rounds[0]!.parties[0]).toMatchObject({ pointsA: 11, pointsB: 10 })
    expect(errorKey(() => apply(file, { ...result, loserScore: 11 }))).toBe('contest_party_invalid_score')
  })

  it('compte les tours manqués et les abandons avec le même score', () => {
    const file = apply(start(6, { points: 11 }), { type: 'addLateTeam', players: ['Zoé'] })
    const late = replay(file).teams.at(-1)!.id
    expect(teamRanking(replay(file)).find((rank) => rank.team.id === late)?.stats).toMatchObject({ pointsScored: 5, pointsConceded: 11 })
    const party = replay(file).rounds[0]!.parties[0]!
    const left = apply(file, { type: 'withdrawTeam', teamId: party.teamA })
    expect(replay(left).rounds[0]!.parties[0]).toMatchObject({ winner: party.teamB, pointsA: 5, pointsB: 11 })
  })

  it('accepte un gagnant sous le score à atteindre seulement avec une durée limite', () => {
    const score = (file: ReturnType<typeof start>, winnerScore: number, loserScore: number) => {
      const party = replay(file).rounds[0]!.parties[0]!
      return apply(file, { type: 'setResult', partyId: party.id, winner: party.teamA, winnerScore, loserScore, seed: 1 })
    }
    const timed = start(4, { minutes: 45 })
    expect(replay(score(timed, 9, 7)).rounds[0]!.parties[0]).toMatchObject({ pointsA: 9, pointsB: 7 })
    expect(errorKey(() => score(timed, 9, 9))).toBe('contest_party_invalid_score')
    expect(errorKey(() => score(timed, 14, 9))).toBe('contest_party_invalid_score')
    expect(errorKey(() => score(start(4, {}), 9, 7))).toBe('contest_party_invalid_score')
    const party = replay(timed).rounds[0]!.parties[0]!
    const corrected = apply(score(timed, 9, 7), { type: 'correctResult', partyId: party.id, winner: party.teamB, winnerScore: 10, loserScore: 8 })
    expect(replay(corrected).rounds[0]!.parties[0]).toMatchObject({ winner: party.teamB, pointsA: 8, pointsB: 10 })
  })

  it('change la durée limite pendant le concours, sans toucher aux résultats', () => {
    let file = apply(start(4, {}), { type: 'setMinutes', minutes: 50 })
    expect(replay(file).configuration.minutes).toBe(50)
    const party = replay(file).rounds[0]!.parties[0]!
    file = apply(file, { type: 'setResult', partyId: party.id, winner: party.teamA, winnerScore: 9, loserScore: 7, seed: 1 })
    file = apply(file, { type: 'setMinutes', minutes: null })
    expect(replay(file).configuration).not.toHaveProperty('minutes')
    expect(replay(file).rounds[0]!.parties[0]).toMatchObject({ pointsA: 9, pointsB: 7 })
    // Une partie arrêtée par le temps reste corrigeable ; les autres vont de nouveau jusqu'au bout.
    const fixed = apply(file, { type: 'correctResult', partyId: party.id, winner: party.teamA, winnerScore: 10, loserScore: 7 })
    expect(replay(fixed).rounds[0]!.parties[0]).toMatchObject({ pointsA: 10, pointsB: 7 })
    const other = replay(file).rounds[0]!.parties[1]!
    expect(errorKey(() => apply(file, { type: 'setResult', partyId: other.id, winner: other.teamA, winnerScore: 9, loserScore: 7, seed: 1 }))).toBe('contest_party_invalid_score')
    expect(errorKey(() => apply(file, { type: 'setMinutes', minutes: 3 }))).toBe('time_limit_invalid')
    expect(contestFileSchema.parse(JSON.parse(JSON.stringify(fixed))).actions).toHaveLength(fixed.actions.length)
  })

  it('garde les réglages dans le fichier et refuse les valeurs absurdes', () => {
    const file = start(4, { points: 11, minutes: 60 })
    expect(contestFileSchema.parse(JSON.parse(JSON.stringify(file))).configuration).toMatchObject({ points: 11, minutes: 60 })
    expect(replay(start(5, { points: 21, minutes: 100 })).configuration).toMatchObject({ points: 21, minutes: 100 })
    const create = (configuration: Partial<ContestConfiguration>) => () =>
      createContestFile({ id: 'x', name: 'x', configuration: { ...DEFAULT_CONFIGURATION, ...configuration }, now: NOW })
    expect(errorKey(create({ points: 1 }))).toBe('contest_configuration_not_available')
    expect(errorKey(create({ minutes: 20.5 }))).toBe('contest_configuration_not_available')
  })
})
