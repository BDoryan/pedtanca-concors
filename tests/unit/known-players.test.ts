import { describe, expect, it } from 'vitest'
import { createContestFile, DEFAULT_CONFIGURATION, dispatch, type ContestAction, type ContestFile } from '../../src/engine'
import { knownPlayers, suggestPlayers } from '../../src/shared/knownPlayers'

const contest = (id: string, ...actions: ContestAction[]): ContestFile =>
  actions.reduce(
    (file, action) => dispatch(file, action, new Date('2026-12-26T14:00:00Z')),
    createContestFile({ id, name: id, configuration: { ...DEFAULT_CONFIGURATION, formation: 'DOUBLETS' }, now: new Date('2026-12-26T14:00:00Z') })
  )
const add = (...players: string[]): ContestAction => ({ type: 'addTeam', players })

describe('joueurs des anciens concours', () => {
  const contests = [
    contest('actuel', add('Zoé Actuelle')),
    contest('b', add('Élodie Martin', 'Jean-Pierre Roux'), { type: 'simulate', count: 4, seed: 1 }),
    contest('a', add('elodie martin', 'Marc Petit'), add('Marrc Petit'), { type: 'removeTeam', teamId: 2 })
  ]
  const known = knownPlayers(contests, 'actuel')

  it('réunit les inscriptions des autres concours, sans la simulation ni les équipes retirées', () => {
    expect(known.map(({ name, contests: count }) => [name, count])).toEqual([
      ['Élodie Martin', 2],
      ['Jean-Pierre Roux', 1],
      ['Marc Petit', 1]
    ])
  })

  it('trouve un nom sans accent, par le prénom, le nom ou les deux dans n’importe quel ordre', () => {
    expect(suggestPlayers(known, 'elo', [])).toEqual(['Élodie Martin'])
    expect(suggestPlayers(known, 'MAR', [])).toEqual(['Élodie Martin', 'Marc Petit'])
    expect(suggestPlayers(known, 'mart élo', [])).toEqual(['Élodie Martin'])
    expect(suggestPlayers(known, 'pierre', [])).toEqual(['Jean-Pierre Roux'])
    expect(suggestPlayers(known, 'jean-p', [])).toEqual(['Jean-Pierre Roux'])
  })

  it('ne propose rien pour une seule lettre, un nom complet ou un joueur déjà inscrit', () => {
    expect(suggestPlayers(known, 'm', [])).toEqual([])
    expect(suggestPlayers(known, 'Marc Petit', [])).toEqual([])
    expect(suggestPlayers(known, 'mar', ['Elodie MARTIN'])).toEqual(['Marc Petit'])
  })
})
