import { describe, expect, it } from 'vitest'
import {
  createContestFile,
  dispatch,
  partiesInProgress,
  replay,
  undo,
  type ContestAction,
  type ContestConfiguration,
  type ContestFile
} from '../../src/engine'
import { contestFileSchema } from '../../src/shared/schema'
import { announcements, followable, publicContest, situationOf } from '../../src/shared/following'

const base = { discipline: 'PETANQUE', course: 'FRAMING_NO_LIMIT', composition: 'SELECTION', formation: 'DOUBLETS' } as const
const now = new Date('2026-12-27T14:00:00Z')
const at = now.toISOString()
const act = (file: ContestFile, ...actions: ContestAction[]) => actions.reduce((current, action) => dispatch(current, action, now), file)
const create = (configuration: ContestConfiguration) => createContestFile({ id: 'c-1', name: 'Concours du club', configuration, now })

/** Joue toutes les parties en cours. */
function playRound(file: ContestFile): ContestFile {
  let next = file
  for (let party = partiesInProgress(replay(next))[0]; party; party = partiesInProgress(replay(next))[0]) {
    next = act(next, { type: 'setResult', partyId: party.id, winner: party.teamB, loserScore: 7, seed: 5, at })
  }
  return next
}

const names = (file: ContestFile) => {
  const state = replay(file)
  return [...state.teams, ...state.entrants].flatMap((team) => team.players)
}
/** L'état sans les noms : tout le reste doit être identique. */
const anonymous = (file: ContestFile) => {
  const state = replay(file)
  const hide = <T extends { players: string[] }>(teams: T[]) => teams.map((team) => ({ ...team, players: team.players.length }))
  return { ...state, id: '', teams: hide(state.teams), entrants: hide(state.entrants) }
}

const cases: [string, ContestConfiguration, (index: number) => string[]][] = [
  ['équipes formées', base, (index) => [`Anna ${index}`, `Bruno ${index}`]],
  ['mêlée', { ...base, composition: 'SCRUM' }, (index) => [`Anna ${index}`]],
  ['mêlée tournante', { ...base, composition: 'ROTATING_SCRUM' }, (index) => [`Anna ${index}`]],
  ['poules', { ...base, course: 'POOLS_DAM' }, (index) => [`Anna ${index}`, `Bruno ${index}`]]
]

describe('version publique', () => {
  it.each(cases)('%s : même concours, sans aucun nom', (_label, configuration, players) => {
    let file = create(configuration)
    for (let index = 1; index <= 9; index++) file = act(file, { type: 'addTeam', players: players(index) })
    file = act(file, { type: 'removeTeam', teamId: 3 }, { type: 'simulate', count: 4, seed: 12 }, { type: 'setTerrains', count: 3, at })
    file = playRound(act(file, { type: 'start', seed: 42, at }))
    if (configuration.course !== 'POOLS_DAM') {
      const late = configuration.composition === 'ROTATING_SCRUM' ? ['Denis Faure'] : ['Denis Faure', 'Emma Blanc']
      file = act(file, { type: 'addLateTeam', players: late, at })
    }
    file = act(file, { type: 'withdrawTeam', teamId: 5, at }, { type: 'nextRound', seed: 8, at })

    const view = publicContest(file, 'CODE22222221', false)
    expect(contestFileSchema.safeParse(view).success).toBe(true)
    expect(view).toMatchObject({ id: 'CODE22222221', redo: [] })
    expect(anonymous(view)).toEqual(anonymous(file))
    const text = JSON.stringify(view)
    for (const name of names(file)) expect(text).not.toContain(name)
    expect(JSON.stringify(announcements(view, false))).not.toMatch(/Anna|Bruno|Denis|Emma/)
    expect(names(publicContest(file, 'CODE22222221', true))).toEqual(names(file))
  })

  it('les noms annulés ne partent pas non plus', () => {
    const file = undo(act(create(base), { type: 'addTeam', players: ['Anna'] }, { type: 'addTeam', players: ['Bruno'] }), now)
    expect(JSON.stringify(publicContest(file, 'CODE22222221', true))).not.toContain('Bruno')
  })

  it('mêlée : le numéro du joueur est celui de son inscription, et reste le même dans son équipe', () => {
    let file = create({ ...base, composition: 'SCRUM' })
    for (let index = 1; index <= 9; index++) file = act(file, { type: 'addTeam', players: [`Joueur ${index}`] })
    file = act(file, { type: 'removeTeam', teamId: 2 })
    const waiting = replay(publicContest(file, 'CODE22222221', false))
    expect(waiting.teams.map((team) => team.players[0])).toEqual([1, 3, 4, 5, 6, 7, 8, 9].map((id) => `Joueur n°${id}`))
    expect(followable(waiting)).toEqual([])
    const started = act(file, { type: 'start', seed: 3, at })
    const [real, shown] = [replay(started), replay(publicContest(started, 'CODE22222221', false))]
    expect(shown.teams.map((team) => team.players)).toEqual(real.teams.map((team) => team.players.map((player) => player.replace(' ', ' n°'))))
    expect(followable(shown)).toHaveLength(4)
  })
})

describe('annonces', () => {
  const contest = () => {
    let file = create({ ...base, formation: 'ONE_ON_ONE' })
    for (const player of ['Anna', 'Bruno', 'Chloé', 'Denis', 'Emma']) file = act(file, { type: 'addTeam', players: [player] })
    return act(file, { type: 'setTerrains', count: 1, at })
  }
  const say = (file: ContestFile, shown = false) =>
    Object.fromEntries(announcements(publicContest(file, 'CODE22222221', shown), shown).map(({ equipe, titre, texte }) => [equipe, `${titre} | ${texte}`]))

  it('terrain, attente, exemption, résultat, puis fin du concours', () => {
    expect(say(contest())).toEqual({})
    let file = act(contest(), { type: 'start', seed: 1, at })
    const round = replay(file).rounds[0]!
    const [first, second] = [round.parties.find((party) => party.terrain === 1)!, round.parties.find((party) => party.terrain === null)!]
    let texts = say(file)
    expect(texts[first.teamA]).toBe(`Équipe n°${first.teamA} : Terrain 1 | Tour numéro 1, contre Équipe n°${first.teamB}`)
    expect(texts[second.teamB]).toBe(`Équipe n°${second.teamB} : En attente d'un terrain | Tour numéro 1, contre Équipe n°${second.teamA}`)
    expect(texts[round.bye!]).toBe(`Équipe n°${round.bye} : Pas de partie à ce tour | Tour numéro 1, gagné d'office 13 à 6`)

    file = act(file, { type: 'setResult', partyId: first.id, winner: first.teamB, loserScore: 7, seed: 2, at })
    texts = say(file, true)
    const player = (id: number) => replay(file).teams.find((team) => team.id === id)!.players[0]
    expect(texts[first.teamA]).toBe(`Équipe n°${first.teamA} : Perdu 7 à 13 | Tour numéro 1, contre Équipe n°${first.teamB} (${player(first.teamB)})`)
    expect(texts[second.teamB]).toContain('Terrain 1')

    file = act(playRound(file), { type: 'finish' })
    expect(Object.values(say(file)).sort()).toEqual([1, 2, 3, 4, 5].map((id) => expect.stringMatching(new RegExp(`^Équipe n°${id} : Concours terminé \\| Place finale : \\d sur 5$`))))
  })

  it('même situation, même clé ; tirage refait, clé différente', () => {
    const keys = (file: ContestFile) => announcements(publicContest(file, 'CODE22222221', false), false).map(({ cle }) => cle)
    const file = act(contest(), { type: 'start', seed: 1, at })
    expect(keys(file)).toEqual(keys(act(contest(), { type: 'start', seed: 1, at })))
    expect(keys(file)).not.toEqual(keys(act(contest(), { type: 'start', seed: 4, at })))
  })

  it('mêlée tournante : on suit un joueur, avec ses partenaires du tour', () => {
    let file = create({ ...base, composition: 'ROTATING_SCRUM' })
    for (const player of ['Anna', 'Bruno', 'Chloé', 'Denis', 'Emma', 'Farid', 'Gilles', 'Hana']) file = act(file, { type: 'addTeam', players: [player] })
    const state = replay(act(file, { type: 'start', seed: 1, at }))
    const anna = followable(state).find((entry) => entry.players[0] === 'Anna')!
    expect(situationOf(state, anna, true)).toMatchObject({
      title: 'À vous de jouer',
      detail: expect.stringMatching(/^Tour numéro 1, avec \S+, contre Équipe n°\d \(\S+, \S+\)$/)
    })
  })
})
