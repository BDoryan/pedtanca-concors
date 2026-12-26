import { describe, expect, it } from 'vitest'
import {
  ContestError,
  createRng,
  currentPartyOf,
  drawRotatingTeams,
  findTeam,
  playerCount,
  playerRanking,
  pointsDifference,
  replay,
  teamRanking,
  teamResults,
  teamsOfEntry,
  undo,
  type ContestAction,
  type ContestFile,
  type ContestState,
  type Formation
} from '../../src/engine'
import { contestFileSchema } from '../../src/shared/schema'
import { apply, drawNextRound, newContest, NOW, playCurrentRound } from './helpers'

function started(count: number, formation: Formation = 'DOUBLETS', seed = 7): ContestFile {
  const actions = Array.from({ length: count }, (_, i): ContestAction => ({ type: 'addTeam', players: [`Joueur ${i + 1}`] }))
  return apply(newContest({ composition: 'ROTATING_SCRUM', formation }), ...actions, { type: 'start', seed })
}

/** Joue le tour en cours et tire le suivant, plusieurs fois. */
function rounds(file: ContestFile, count: number, seed = 1): ContestFile {
  let current = file
  for (let i = 1; i < count; i++) current = drawNextRound(playCurrentRound(current), seed + i)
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

/** Joueurs du tour, équipe par équipe. */
const teamsOfRound = (state: ContestState, round: number): string[][] =>
  state.teams.filter((team) => team.round === round).map((team) => team.players)

function repeatedPartners(state: ContestState): number {
  const seen = new Set<string>()
  let repeated = 0
  for (const { players } of state.teams) {
    for (const [i, a] of players.entries()) {
      for (const b of players.slice(i + 1)) {
        const key = [a, b].sort().join('/')
        if (seen.has(key)) repeated++
        seen.add(key)
      }
    }
  }
  return repeated
}

describe('mêlée tournante', () => {
  it('place chaque joueur dans une équipe à chaque tour, numérotée à partir de 1', () => {
    const state = replay(rounds(started(14), 3))
    for (const round of [1, 2, 3]) {
      expect(teamsOfRound(state, round).flat().sort()).toEqual(state.entrants.flatMap((entrant) => entrant.players).sort())
      expect(state.teams.filter((team) => team.round === round).map((team) => team.number)).toEqual([1, 2, 3, 4, 5, 6])
      expect(state.rounds[round - 1]).toMatchObject({ bye: null })
      expect(state.rounds[round - 1]?.parties).toHaveLength(3)
    }
    expect(new Set(state.teams.map((team) => team.id)).size).toBe(18)
    expect(playerCount(state)).toBe(14)
  })

  it.each([
    [8, 'DOUBLETS', 4],
    [12, 'DOUBLETS', 5],
    [13, 'DOUBLETS', 5],
    [16, 'DOUBLETS', 5],
    [40, 'DOUBLETS', 6],
    [18, 'TRIPLETS', 4],
    [48, 'TRIPLETS', 5]
  ] as const)('ne remet pas ensemble les mêmes partenaires (%i joueurs, %s, %i tours)', (count, formation, played) => {
    for (const seed of [1, 2, 3, 4, 5]) {
      expect(repeatedPartners(replay(rounds(started(count, formation, seed), played, seed * 10)))).toBe(0)
    }
  })

  it('classe les joueurs, avec les résultats de leurs équipes de chaque tour', () => {
    const state = replay(playCurrentRound(rounds(started(11), 3)))
    const ranking = teamRanking(state)
    expect(ranking).toHaveLength(11)
    for (const { team: player, stats } of ranking) {
      const results = teamResults(state, player.id)
      expect(results.map((result) => result.round)).toEqual([3, 2, 1])
      for (const result of results) expect(findTeam(state, result.team!)?.players).toContain(player.players[0])
      expect(results.filter((result) => result.won)).toHaveLength(stats.wins)
      expect(results.reduce((sum, result) => sum + result.points - result.opponentPoints, 0)).toBe(pointsDifference(stats))
    }
    expect(playerRanking(state).map((rank) => rank.player)).toEqual(ranking.map((rank) => rank.team.players[0]))
  })

  it('accepte un joueur en retard, placé au tirage suivant avec un tour perdu', () => {
    let file = apply(started(8), { type: 'addLateTeam', players: ['Zoé'] })
    expect(currentPartyOf(replay(file), 9)).toBeUndefined()
    expect(errorKey(() => apply(file, { type: 'addLateTeam', players: ['joueur 3'] }))).toBe('scrum_player_already_registered')
    file = rounds(file, 2)
    const state = replay(file)
    expect(teamsOfEntry(state, 9)).toHaveLength(1)
    expect(teamResults(state, 9).map((result) => result.kind)).toEqual(['missed'])
    expect(teamRanking(state).find((rank) => rank.team.id === 9)?.stats).toMatchObject({ losses: 1, pointsScored: 6, pointsConceded: 13 })
  })

  it("ne tire plus un joueur parti, sans faire perdre ses partenaires d'office", () => {
    const file = apply(started(9), { type: 'withdrawTeam', teamId: 2 })
    expect(replay(file).rounds[0]?.parties.every((party) => party.winner === null)).toBe(true)
    expect(errorKey(() => apply(file, { type: 'withdrawTeam', teamId: 2 }))).toBe('scrum_player_already_withdrawn')
    const state = replay(rounds(file, 2))
    expect(teamsOfRound(state, 2).flat()).not.toContain('Joueur 2')
    expect(teamsOfRound(state, 2).flat()).toHaveLength(8)
    expect(teamResults(state, 2)).toHaveLength(1)
  })

  it('continue jusqu’à 4 joueurs ; à 7, des joueurs différents sont exemptés', () => {
    let file = started(8)
    const exempted: string[] = []
    file = apply(file, { type: 'withdrawTeam', teamId: 8 })
    for (let round = 2; round <= 4; round++) {
      file = drawNextRound(playCurrentRound(file), round)
      const state = replay(file)
      exempted.push(...(findTeam(state, state.rounds.at(-1)!.bye!)?.players ?? []))
      expect(teamsOfRound(state, round).map((team) => team.length)).toEqual([2, 3, 2])
    }
    expect(new Set(exempted).size).toBe(6)
    for (const teamId of [7, 6, 5]) {
      file = drawNextRound(playCurrentRound(apply(file, { type: 'withdrawTeam', teamId })))
      expect(replay(file).rounds.at(-1)?.parties).toHaveLength(1)
      expect(replay(file).rounds.at(-1)?.bye).toBeNull()
    }
    expect(errorKey(() => apply(file, { type: 'withdrawTeam', teamId: 1 }))).toBe('scrum_withdraw_minimum')
  })

  it('se relit à l’identique, s’annule, et retire les équipes d’un dernier tour non joué', () => {
    const file = rounds(started(12, 'TRIPLETS'), 3)
    expect(replay(contestFileSchema.parse(JSON.parse(JSON.stringify(file))))).toEqual(replay(file))
    expect(teamsOfRound(replay(undo(file, NOW)), 3)).toEqual([])
    const finished = replay(apply(file, { type: 'finish' }))
    expect(finished.rounds).toHaveLength(2)
    expect(teamsOfRound(finished, 3)).toEqual([])
  })

  it('tire vite, même avec beaucoup de joueurs', () => {
    const state = replay(started(500))
    const begin = performance.now()
    drawRotatingTeams(state, 2, createRng(3))
    expect(performance.now() - begin).toBeLessThan(500)
  })
})
