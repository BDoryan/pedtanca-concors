import { describe, expect, it } from 'vitest'
import {
  checkStart,
  ContestError,
  MINIMUM_SCRUM_PLAYERS,
  registersPlayers,
  replay,
  scrumTeamSizes,
  undo,
  type ContestAction,
  type ContestFile,
  type Formation
} from '../../src/engine'
import { contestFileSchema } from '../../src/shared/schema'
import { apply, drawNextRound, newContest, NOW, playCurrentRound } from './helpers'

function withPlayers(count: number, formation: Formation = 'DOUBLETS'): ContestFile {
  const actions = Array.from({ length: count }, (_, i): ContestAction => ({ type: 'addTeam', players: [`Joueur ${i + 1}`] }))
  return apply(newContest({ composition: 'SCRUM', formation }), ...actions)
}

const start = (file: ContestFile, seed = 7): ContestFile => apply(file, { type: 'start', seed })

function errorKey(fn: () => unknown): string | undefined {
  try {
    fn()
  } catch (error) {
    if (error instanceof ContestError) return error.key
    throw error
  }
  return undefined
}

describe('taille des équipes de la mêlée', () => {
  it.each(['DOUBLETS', 'TRIPLETS'] as const)('place tout le monde dans un nombre pair d’équipes de 2 ou 3 (%s)', (formation) => {
    for (let players = MINIMUM_SCRUM_PLAYERS; players <= 300; players++) {
      const sizes = scrumTeamSizes(players, formation)
      expect(sizes.reduce((sum, size) => sum + size, 0)).toBe(players)
      expect(sizes.length % 2).toBe(0)
      expect(sizes.length).toBeGreaterThanOrEqual(4)
      expect(sizes.every((size) => size === 2 || size === 3)).toBe(true)
      // Peu d'équipes d'appoint : 3 triplettes au plus en doublette, 5 doublettes au plus en triplette.
      const extras = sizes.filter((size) => size !== (formation === 'DOUBLETS' ? 2 : 3)).length
      expect(extras).toBeLessThanOrEqual(formation === 'DOUBLETS' ? 3 : 5)
    }
  })

  it('donne les formations attendues', () => {
    expect(scrumTeamSizes(16, 'DOUBLETS')).toEqual([2, 2, 2, 2, 2, 2, 2, 2])
    expect(scrumTeamSizes(11, 'DOUBLETS')).toEqual([2, 3, 3, 3])
    expect(scrumTeamSizes(12, 'TRIPLETS')).toEqual([3, 3, 3, 3])
    expect(scrumTeamSizes(17, 'TRIPLETS')).toEqual([3, 3, 3, 3, 3, 2])
    expect(scrumTeamSizes(7, 'DOUBLETS')).toEqual([])
  })
})

describe('mêlée', () => {
  it('inscrit des joueurs seuls, à partir de 8 pour démarrer', () => {
    expect(replay(withPlayers(7)).status).toBe('WAITING')
    expect(checkStart(replay(withPlayers(7))).map((rule) => rule.key)).toEqual(['scrum_minimum_players'])
    const ready = replay(withPlayers(9))
    expect(ready.status).toBe('READY')
    expect(registersPlayers(ready)).toBe(true)
    expect(checkStart(ready)).toEqual([])
    expect(errorKey(() => apply(withPlayers(1), { type: 'addTeam', players: ['A', 'B'] }))).toBe('complete_form')
    expect(errorKey(() => apply(withPlayers(1), { type: 'addTeam', players: ['joueur 1'] }))).toBe('scrum_player_already_registered')
  })

  it('tire au démarrage des équipes numérotées, sans oublier ni répéter un joueur', () => {
    const file = apply(withPlayers(14), { type: 'removeTeam', teamId: 3 })
    const state = replay(start(file))
    expect(registersPlayers(state)).toBe(false)
    expect(state.teams.map((team) => team.id)).toEqual([1, 2, 3, 4, 5, 6])
    expect(state.teams.map((team) => team.players.length)).toEqual([2, 2, 2, 2, 2, 3])
    const drawn = state.teams.flatMap((team) => team.players)
    expect([...drawn].sort()).toEqual(replay(file).teams.flatMap((team) => team.players).sort())
    expect(state.rounds[0]?.parties).toHaveLength(3)
    expect(state.rounds[0]?.bye).toBeNull()
  })

  it('refait le même tirage à la relecture, un autre avec une autre graine', () => {
    const file = withPlayers(20)
    expect(replay(start(file, 5)).teams).toEqual(replay(start(file, 5)).teams)
    expect(replay(start(file, 5)).teams).not.toEqual(replay(start(file, 6)).teams)
  })

  it('garde les mêmes équipes à chaque tour, et revient aux joueurs si le démarrage est annulé', () => {
    const started = start(withPlayers(12, 'TRIPLETS'))
    const later = drawNextRound(playCurrentRound(started))
    expect(replay(later).teams).toEqual(replay(started).teams)
    expect(replay(undo(started, NOW)).teams).toHaveLength(12)
  })

  it('accepte ensuite une équipe en retard, avec le numéro suivant', () => {
    const state = replay(apply(start(withPlayers(8)), { type: 'addLateTeam', players: ['Zoé', 'Yves'] }))
    expect(state.teams.at(-1)).toMatchObject({ id: 5, players: ['Zoé', 'Yves'], joinedRound: 2 })
  })

  it('simule des joueurs, et le fichier enregistré reste valide', () => {
    const file = start(apply(newContest({ composition: 'SCRUM', formation: 'DOUBLETS' }), { type: 'simulate', count: 10, seed: 3 }))
    expect(replay(file).teams.map((team) => team.players.length)).toEqual([2, 2, 3, 3])
    expect(contestFileSchema.parse(JSON.parse(JSON.stringify(file)))).toEqual(file)
  })
})
