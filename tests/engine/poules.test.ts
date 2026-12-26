import { describe, expect, it } from 'vitest'
import {
  aliveIn,
  canDrawNextRound,
  championOf,
  ContestError,
  createRng,
  drawPools,
  knockoutComplete,
  knockoutSize,
  loserOf,
  minimumEntries,
  playerRanking,
  poolOf,
  poolsComplete,
  poolStanding,
  replay,
  teamRanking,
  undo,
  type ContestAction,
  type ContestConfiguration,
  type ContestFile
} from '../../src/engine'
import { contestFileSchema } from '../../src/shared/schema'
import { apply, drawNextRound, newContest, playCurrentRound } from './helpers'

function started(count: number, options: Partial<ContestConfiguration> = {}, seed = 7): ContestFile {
  const actions = Array.from({ length: count }, (_, i): ContestAction => ({ type: 'addTeam', players: [`A${i + 1}`, `B${i + 1}`] }))
  return apply(newContest({ course: 'POOLS_DAM', formation: 'DOUBLETS', ...options }), ...actions, { type: 'start', seed })
}

/** Joue jusqu'à ce qu'il n'y ait plus de tour à tirer. */
function playAll(file: ContestFile): ContestFile {
  let current = playCurrentRound(file)
  for (let guard = 0; canDrawNextRound(replay(current)); guard++) {
    if (guard > 20) throw new Error('le concours ne se termine pas')
    current = playCurrentRound(drawNextRound(current, 100 + guard))
  }
  return current
}

function errorKey(fn: () => unknown): string | undefined {
  try {
    fn()
  } catch (error) {
    if (error instanceof ContestError) return error.key
    throw error
  }
  return undefined
}

describe('poules', () => {
  it('répartit en poules de 4 et de 3, sans oublier personne', () => {
    for (let count = 6; count <= 70; count++) {
      const ids = Array.from({ length: count }, (_, i) => i + 1)
      const pools = drawPools(ids, createRng(count))
      expect(pools.every((pool) => pool.length === 3 || pool.length === 4), `${count} équipes`).toBe(true)
      expect(pools.flat().sort((a, b) => a - b)).toEqual(ids)
    }
  })

  it('exige 6 équipes, et accepte un nombre impair', () => {
    expect(replay(apply(newContest({ course: 'POOLS_DAM', formation: 'DOUBLETS' }))).status).toBe('WAITING')
    expect(errorKey(() => started(5))).toBeDefined()
    expect(replay(started(7)).pools.map((pool) => pool.length)).toEqual([4, 3])
  })

  it('poule de 4 : gagnants, perdants, puis barrage ; deux qualifiées et deux éliminées', () => {
    let file = playCurrentRound(started(8))
    file = playCurrentRound(drawNextRound(file, 2))
    expect(replay(file).rounds[1]!.parties.map((party) => party.stage)).toEqual(['WINNERS', 'WINNERS', 'LOSERS', 'LOSERS'])
    file = drawNextRound(file, 3)
    expect(replay(file).rounds[2]!.parties.map((party) => party.stage)).toEqual(['BARRAGE', 'BARRAGE'])
    expect(poolsComplete(replay(file))).toBe(false)
    const state = replay(playCurrentRound(file))
    expect(poolsComplete(state)).toBe(true)
    for (const [index, pool] of state.pools.entries()) {
      const { first, second, out } = poolStanding(state, index + 1)
      expect([first, second, ...out].sort()).toEqual([...pool].sort())
      const wins = (id: number | null) => state.rounds.flatMap((r) => r.parties).filter((p) => p.winner === id).length
      expect([wins(first), wins(second), wins(out[0]!), wins(out[1]!)]).toEqual([2, 2, 1, 0])
    }
  })

  it('poule de 3 : l’exemptée rencontre le gagnant, puis barrage contre le premier perdant', () => {
    const file = playCurrentRound(drawNextRound(playCurrentRound(started(6)), 2))
    const state = replay(drawNextRound(file, 3))
    for (const [index, pool] of state.pools.entries()) {
      const of = (round: number) => state.rounds[round]!.parties.filter((party) => party.pool === index + 1)
      expect([of(0).length, of(1).length, of(2).length]).toEqual([1, 1, 1])
      expect([of(1)[0]!.teamA, of(1)[0]!.teamB]).toContain(pool[2])
      expect([of(2)[0]!.teamA, of(2)[0]!.teamB].sort()).toEqual([loserOf(of(0)[0]!), loserOf(of(1)[0]!)].sort())
    }
  })

  it('va jusqu’à un seul vainqueur, quel que soit le nombre d’équipes, avec ou sans concours B', () => {
    for (const consolation of [false, true]) {
      for (let count = 6; count <= 40; count++) {
        const state = replay(playAll(started(count, { consolation }, count)))
        const label = `${count} équipes, B ${consolation}`
        expect(knockoutComplete(state), label).toBe(true)
        const champion = championOf(state, 'A')
        expect(teamRanking(state)[0]!.team.id, label).toBe(champion)
        expect(state.rounds.flatMap((round) => round.parties).some((party) => party.bracket === 'B')).toBe(consolation)
        // Une équipe ne joue jamais deux parties dans le même tour.
        for (const round of state.rounds) {
          const ids = round.parties.flatMap((party) => [party.teamA, party.teamB])
          expect(new Set(ids).size, label).toBe(ids.length)
        }
        expect(teamRanking(state), label).toHaveLength(count)
      }
    }
  })

  it('cadrage : ramène à 2, 4, 8 ou 16 équipes, joué par les secondes de poule', () => {
    // 12 équipes : 3 poules, 6 qualifiées, donc 2 parties de cadrage pour arriver à 4.
    let file = started(12)
    for (let round = 2; round <= 4; round++) file = drawNextRound(playCurrentRound(file), round)
    const state = replay(file)
    const framing = state.rounds[3]!.parties
    expect(framing).toHaveLength(2)
    expect(knockoutSize(state, 'A', 4)).toBe(0)
    const seconds = state.pools.map((_, index) => poolStanding(state, index + 1).second)
    const playing = framing.flatMap((party) => [party.teamA, party.teamB])
    expect(seconds.every((id) => playing.includes(id!))).toBe(true)
    const after = replay(playCurrentRound(file))
    expect(aliveIn(after, 'A')).toHaveLength(4)
  })

  it('évite que deux équipes d’une même poule se retrouvent au premier tour de la phase finale', () => {
    for (let seed = 1; seed <= 20; seed++) {
      let file = started(16, {}, seed)
      for (let round = 2; round <= 4; round++) file = drawNextRound(playCurrentRound(file), seed * 10 + round)
      const state = replay(file)
      expect(state.rounds[3]!.parties).toHaveLength(4)
      for (const party of state.rounds[3]!.parties) expect(poolOf(state, party.teamA)).not.toBe(poolOf(state, party.teamB))
    }
  })

  it('refuse un tour de plus après la finale', () => {
    const file = playAll(started(8))
    expect(canDrawNextRound(replay(file))).toBe(false)
    expect(errorKey(() => drawNextRound(file, 1))).toBe('pools_nothing_to_draw')
  })

  it('une équipe qui abandonne perd d’office ses parties suivantes', () => {
    let file = playCurrentRound(started(8))
    const gone = replay(file).rounds[0]!.parties[0]!.winner!
    file = apply(file, { type: 'withdrawTeam', teamId: gone })
    const state = replay(drawNextRound(file, 2))
    const party = state.rounds[1]!.parties.find((entry) => [entry.teamA, entry.teamB].includes(gone))!
    expect(party.winner).not.toBe(gone)
    expect(party.winner).not.toBeNull()
    expect(knockoutComplete(replay(playAll(drawNextRound(file, 2))))).toBe(true)
  })

  it('refuse les équipes en retard : les poules sont déjà tirées', () => {
    expect(errorKey(() => apply(started(8), { type: 'addLateTeam', players: ['X', 'Y'] }))).toBe('pools_no_late_team')
  })

  it('le gagnant ne change plus une fois le tour suivant tiré, mais les points si', () => {
    const file = drawNextRound(playCurrentRound(started(8)), 2)
    const party = replay(file).rounds[0]!.parties[0]!
    const correct = (winner: number, loserScore: number): ContestAction => ({ type: 'correctResult', partyId: party.id, winner, loserScore })
    expect(errorKey(() => apply(file, correct(loserOf(party), 5)))).toBe('pools_winner_locked')
    expect(errorKey(() => apply(file, correct(party.winner!, 3)))).toBeUndefined()
    // Avant le tirage suivant, tout se corrige.
    expect(errorKey(() => apply(undo(file, new Date()), correct(loserOf(party), 5)))).toBeUndefined()
  })

  it('à la mêlée : il faut assez de joueurs pour deux poules', () => {
    const configuration = { discipline: 'PETANQUE', course: 'POOLS_DAM', composition: 'SCRUM', formation: 'DOUBLETS' } as const
    const minimum = minimumEntries(configuration)
    const actions = Array.from({ length: minimum }, (_, i): ContestAction => ({ type: 'addTeam', players: [`J${i + 1}`] }))
    const state = replay(apply(newContest(configuration), ...actions, { type: 'start', seed: 3 }))
    expect(state.teams.length).toBeGreaterThanOrEqual(6)
    expect(errorKey(() => apply(newContest(configuration), ...actions.slice(1), { type: 'start', seed: 3 }))).toBeDefined()
    expect(playerRanking(state)).toHaveLength(minimum)
  })

  it('se sauvegarde et se relit à l’identique, avec l’option du concours B', () => {
    const file = playAll(started(13, { consolation: true }))
    const saved = contestFileSchema.parse(JSON.parse(JSON.stringify(file)))
    expect(replay(saved as ContestFile)).toEqual(replay(file))
  })
})
