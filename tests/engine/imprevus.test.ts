import { describe, expect, it } from 'vitest'
import {
  activeTeams,
  canFinish,
  ContestError,
  finishedPartiesOf,
  generateRound,
  createRng,
  isRoundComplete,
  lateTeamOpponent,
  partiesInProgress,
  redo,
  replay,
  pointsDifference,
  teamRanking,
  teamResults,
  undo,
  type ContestAction,
  type ContestFile,
  type ContestState
} from '../../src/engine'
import { contestFileSchema } from '../../src/shared/schema'
import { apply, drawNextRound, NOW, playCurrentRound, withTeams } from './helpers'

const start = (teams: number, seed = 7): ContestFile => apply(withTeams(teams), { type: 'start', seed })
const last = (file: ContestFile) => replay(file).rounds.at(-1)!
const stats = (file: ContestFile, id: number) => teamRanking(replay(file)).find((rank) => rank.team.id === id)!.stats

function errorKey(fn: () => unknown): string | undefined {
  try {
    fn()
  } catch (error) {
    if (error instanceof ContestError) return error.key
    throw error
  }
  return undefined
}

/** Rencontres jouées plus d'une fois. */
function rematches(file: ContestFile): number {
  const seen = new Set<string>()
  let count = 0
  for (const party of replay(file).rounds.flatMap((round) => round.parties)) {
    const key = [party.teamA, party.teamB].sort((a, b) => a - b).join('-')
    if (seen.has(key)) count++
    seen.add(key)
  }
  return count
}

/** Le même concours sans son dernier tirage. */
function playedOnly(file: ContestFile): ContestFile {
  return { ...file, actions: file.actions.slice(0, -1) }
}

/** Essaie tous les tirages possibles, avec les équipes qui peuvent être exemptées. */
function existsWithoutRematch(state: ContestState): boolean {
  const met = new Set(state.rounds.flatMap((round) => round.parties.flatMap((p) => [`${p.teamA}-${p.teamB}`, `${p.teamB}-${p.teamA}`])))
  const pairable = (ids: number[]): boolean => {
    const [first, ...rest] = ids
    return first === undefined || rest.some((id) => !met.has(`${first}-${id}`) && pairable(rest.filter((other) => other !== id)))
  }
  const ids = state.teams.map((team) => team.id)
  if (ids.length % 2 === 0) return pairable(ids)
  const byes = (id: number) => state.rounds.filter((round) => round.bye === id).length
  const fewest = Math.min(...ids.map(byes))
  return ids.filter((id) => byes(id) === fewest).some((id) => pairable(ids.filter((other) => other !== id)))
}

function play(file: ContestFile, rounds: number, seed: number): ContestFile {
  let current = file
  for (let round = 1; round < rounds; round++) current = drawNextRound(playCurrentRound(current, (round * seed) % 13), seed + round)
  return playCurrentRound(current)
}

describe('tirage sans revanche', () => {
  it('ne refait jamais une rencontre dans un concours ordinaire', () => {
    for (const [teams, rounds] of [[4, 3], [9, 4], [16, 5], [33, 5]] as const) {
      for (let seed = 1; seed <= 12; seed++) {
        expect(rematches(play(start(teams, seed), rounds, seed)), `${teams} équipes, graine ${seed}`).toBe(0)
      }
    }
  })

  it('ne refait une rencontre que si aucun autre tirage n’existe', () => {
    for (const teams of [5, 6, 7, 8]) {
      for (let seed = 1; seed <= 12; seed++) {
        let file = playCurrentRound(start(teams, seed))
        for (let round = 2; round <= 7; round++) {
          const before = replay(file)
          file = drawNextRound(file, seed + round)
          if (rematches(file) > rematches(playedOnly(file))) {
            expect(existsWithoutRematch(before), `${teams} équipes, graine ${seed}, tour ${round}`).toBe(false)
          }
          file = playCurrentRound(file, (round * seed) % 13)
        }
      }
    }
  })

  it('accepte une revanche quand tout le monde s’est déjà rencontré', () => {
    const file = play(start(4), 4, 3)
    expect(replay(file).rounds).toHaveLength(4)
    expect(last(file).parties).toHaveLength(2)
    expect(rematches(file)).toBe(2)
  })

  it('n’exempte pas deux fois une équipe avant les autres', () => {
    const byes = replay(play(start(5), 5, 2)).rounds.map((round) => round.bye)
    expect(new Set(byes).size).toBe(5)
  })

  it('reste immédiat avec 512 équipes', () => {
    // Résultats ajoutés d'un bloc : `dispatch` rejouerait tout le concours à chaque score.
    let file = apply(withTeams(0), { type: 'simulate', count: 512, seed: 1 }, { type: 'start', seed: 1 })
    for (let round = 2; round <= 5; round++) {
      const results = last(file).parties.map((party, index): ContestAction => ({
        type: 'setResult', partyId: party.id, winner: party.teamA, loserScore: index % 13, seed: 1
      }))
      file = { ...file, actions: [...file.actions, ...results] }
      if (round < 5) file = drawNextRound(file, round)
    }
    const state = replay(file)
    const began = performance.now()
    generateRound(state, 5, createRng(1), null, true)
    expect(performance.now() - began).toBeLessThan(500)
    expect(state.rounds).toHaveLength(4)
    expect(rematches(file)).toBe(0)
  })

  it('rejoue à l’identique les tirages enregistrés avant la 3.1', () => {
    // Fichier d'avant : l'action « nextRound » ne porte pas `noRematch`, les voisins au classement se rencontrent.
    let file = start(4)
    for (let round = 0; round < 3; round++) {
      file = playCurrentRound(file)
      const order = teamRanking(replay(file)).map((rank) => rank.team.id)
      file = { ...file, actions: [...file.actions, { type: 'nextRound', seed: 1, at: NOW.toISOString() }] }
      expect(last(file).parties.flatMap((party) => [party.teamA, party.teamB])).toEqual(order)
    }
  })
})

describe('correction d’un résultat', () => {
  it('corrige une partie d’un ancien tour sans toucher aux tours suivants', () => {
    const before = drawNextRound(playCurrentRound(start(6)))
    const party = replay(before).rounds[0]!.parties[0]!
    const file = apply(before, { type: 'correctResult', partyId: party.id, winner: party.teamB, loserScore: 3 })
    expect(replay(file).rounds[0]!.parties[0]).toMatchObject({ winner: party.teamB, pointsA: 3, pointsB: 13, finishedAt: party.finishedAt })
    expect(last(file)).toEqual(last(before))
    expect(stats(file, party.teamB).wins).toBe(1)
    expect(stats(file, party.teamA)).toMatchObject({ wins: 0, losses: 1 })
    expect(replay(undo(file, NOW))).toEqual(replay(before))
    expect(replay(redo(undo(file, NOW), NOW))).toEqual(replay(file))
  })

  it('corrige aussi un concours terminé, mais pas une partie en cours', () => {
    const finished = apply(playCurrentRound(start(4)), { type: 'finish' })
    const party = last(finished).parties[0]!
    const correct = { type: 'correctResult', partyId: party.id, winner: party.teamA, loserScore: 12 } as const
    expect(last(apply(finished, correct)).parties[0]).toMatchObject({ pointsB: 12 })
    expect(errorKey(() => apply(start(4), correct))).toBe('contest_party_not_finished')
    expect(errorKey(() => apply(finished, { ...correct, loserScore: 13 }))).toBe('contest_party_invalid_score')
    expect(errorKey(() => apply(finished, { ...correct, partyId: 'r9-p9' }))).toBe('contest_party_not_found')
  })
})

describe('équipe en retard', () => {
  it('entre au tour suivant, le tour manqué étant perdu 6 à 13', () => {
    let file = apply(start(4), { type: 'addLateTeam', players: ['Retardataire'] })
    expect(last(file).parties).toHaveLength(2)
    expect(stats(file, 5)).toMatchObject({ wins: 0, losses: 1, pointsScored: 6, pointsConceded: 13, coursePoints: 1 })
    file = drawNextRound(playCurrentRound(file))
    const round = last(file)
    expect([...round.parties.flatMap((party) => [party.teamA, party.teamB]), round.bye].sort()).toEqual([1, 2, 3, 4, 5])
    // Toutes les équipes ont autant de parties comptées.
    file = playCurrentRound(file)
    expect(new Set(teamRanking(replay(file)).map((rank) => rank.stats.coursePoints))).toEqual(new Set([2]))
  })

  it('joue tout de suite contre l’équipe exemptée', () => {
    const before = apply(start(5), { type: 'setTerrains', count: 2 })
    const bye = last(before).bye!
    expect(lateTeamOpponent(replay(before))).toBe(bye)
    let file = apply(before, { type: 'addLateTeam', players: ['Retardataire'], playNow: true })
    expect(last(file).bye).toBeNull()
    expect(last(file).parties.at(-1)).toMatchObject({ teamA: bye, teamB: 6, terrain: null, startedAt: null })
    expect(stats(file, 6).losses).toBe(0)
    expect(stats(file, bye).wins).toBe(0)
    file = playCurrentRound(file)
    expect(last(file).parties.at(-1)?.terrain).not.toBeNull()
    expect(isRoundComplete(replay(file))).toBe(true)
  })

  it('refuse un joueur déjà inscrit, un concours pas lancé, ou de jouer sans équipe exemptée', () => {
    expect(errorKey(() => apply(start(4), { type: 'addLateTeam', players: ['joueur 1-1'] }))).toBe(
      'contest_add_team_exception_players_already_in_list'
    )
    expect(errorKey(() => apply(withTeams(4), { type: 'addLateTeam', players: ['A'] }))).toBe('contest_not_in_progress')
    expect(errorKey(() => apply(start(4), { type: 'addLateTeam', players: ['A'], playNow: true }))).toBe('contest_late_team_no_opponent')
  })
})

describe('abandon', () => {
  it('donne la partie en cours à l’adversaire 13 à 6 et ne tire plus l’équipe', () => {
    let file = start(6)
    const party = last(file).parties[0]!
    file = apply(file, { type: 'withdrawTeam', teamId: party.teamA })
    expect(last(file).parties[0]).toMatchObject({ winner: party.teamB, pointsA: 6, pointsB: 13 })
    expect(activeTeams(replay(file))).toHaveLength(5)
    for (const other of partiesInProgress(replay(file))) {
      file = apply(file, { type: 'setResult', partyId: other.id, winner: other.teamA, loserScore: 5, seed: 1 })
    }
    file = drawNextRound(file)
    const round = last(file)
    expect(round.parties.flatMap((p) => [p.teamA, p.teamB]).concat(round.bye!)).not.toContain(party.teamA)
    expect(round.parties).toHaveLength(2)
    file = playCurrentRound(file)
    expect(canFinish(replay(file))).toBe(true)
    expect(teamRanking(replay(file)).at(-1)?.team.id).toBe(party.teamA)
    expect(finishedPartiesOf(replay(file), party.teamA)).toHaveLength(1)
  })

  it('libère son terrain pour la partie qui attend', () => {
    let file = apply(start(6), { type: 'setTerrains', count: 1 })
    const playing = last(file).parties.find((party) => party.terrain === 1)!
    file = apply(file, { type: 'withdrawTeam', teamId: playing.teamB })
    expect(partiesInProgress(replay(file)).filter((party) => party.terrain === 1)).toHaveLength(1)
  })

  it('garde au moins deux équipes et refuse un second abandon', () => {
    let file = apply(start(4), { type: 'withdrawTeam', teamId: 1 })
    expect(errorKey(() => apply(file, { type: 'withdrawTeam', teamId: 1 }))).toBe('contest_team_already_withdrawn')
    file = apply(file, { type: 'withdrawTeam', teamId: 2 })
    expect(errorKey(() => apply(file, { type: 'withdrawTeam', teamId: 3 }))).toBe('contest_withdraw_minimum')
  })
})

it('le fichier avec ces actions reste valide après enregistrement', () => {
  let file = apply(start(5), { type: 'addLateTeam', players: ['Retardataire'], playNow: true }, { type: 'withdrawTeam', teamId: 1 })
  const party = last(file).parties.find((p) => p.winner !== null)!
  file = drawNextRound(apply(playRemaining(file), { type: 'correctResult', partyId: party.id, winner: party.teamA, loserScore: 2 }))
  const saved = contestFileSchema.parse(JSON.parse(JSON.stringify(file)))
  expect(replay(saved)).toEqual(replay(file))
})

function playRemaining(file: ContestFile): ContestFile {
  return partiesInProgress(replay(file)).reduce(
    (current, party) => apply(current, { type: 'setResult', partyId: party.id, winner: party.teamA, loserScore: 5, seed: 1 }),
    file
  )
}

describe("résultats d'une équipe", () => {
  it('expliquent ses chiffres au classement, exemptions et tours manqués compris', () => {
    let file = playCurrentRound(start(5))
    file = apply(file, { type: 'addLateTeam', players: ['En retard'] })
    file = playCurrentRound(drawNextRound(file))
    const state = replay(file)
    for (const { team, stats: totals } of teamRanking(state)) {
      const results = teamResults(state, team.id)
      expect(results.map((result) => result.round)).toEqual([2, 1])
      expect(results.filter((result) => result.won)).toHaveLength(totals.wins)
      expect(results.reduce((sum, result) => sum + result.points - result.opponentPoints, 0)).toBe(pointsDifference(totals))
    }
    expect(teamResults(state, 6).map((result) => result.kind)).toEqual(['party', 'missed'])
    expect(state.teams.flatMap((team) => teamResults(state, team.id)).filter((result) => result.kind === 'bye')).toHaveLength(1)
  })

  it('sont vides avant le démarrage', () => {
    expect(teamResults(replay(withTeams(4)), 1)).toEqual([])
  })
})
