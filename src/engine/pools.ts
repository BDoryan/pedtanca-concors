import type { ContestConfiguration } from './configuration'
import { pairTeams, meetingsOf } from './pairing'
import { shuffle, type Rng } from './rng'
import type { Bracket, ContestState, Party, PoolStage, Round } from './types'

/** Il faut deux poules de trois pour qu'une phase finale ait un sens. */
export const MINIMUM_POOL_TEAMS = 6

export function hasPools(configuration: ContestConfiguration): boolean {
  return configuration.course === 'POOLS_DAM'
}

/** Répartit les équipes en poules de quatre, complétées par des poules de trois. */
export function drawPools(teamIds: readonly number[], rng: Rng): number[][] {
  const order = shuffle(teamIds, rng)
  const count = Math.ceil(order.length / 4)
  const threes = count * 4 - order.length
  let from = 0
  return Array.from({ length: count }, (_, index) => {
    const size = index < count - threes ? 4 : 3
    from += size
    return order.slice(from - size, from)
  })
}

/** Rencontre à créer : les deux équipes, et sa place dans le concours. */
export interface Fixture {
  teamA: number
  teamB: number
  pool?: number
  stage?: PoolStage
  bracket?: Bracket
}

export const loserOf = (party: Party): number => (party.winner === party.teamA ? party.teamB : party.teamA)

function poolParty(state: ContestState, pool: number, stage: PoolStage): Party | undefined {
  return state.rounds.flatMap((round) => round.parties).find((party) => party.pool === pool && party.stage === stage)
}

/**
 * Rencontres d'un tour de poules (de 1 à 3).
 * 1 : première partie. 2 : les gagnants entre eux, les perdants entre eux. 3 : barrage entre le perdant
 * des gagnants et le gagnant des perdants. Dans une poule de trois, la troisième équipe est exemptée
 * au premier tour et rencontre le gagnant ; il n'y a pas de partie entre perdants.
 */
function poolFixtures(state: ContestState, number: number): Fixture[] {
  const fixtures: Fixture[] = state.pools.flatMap((teams, index): Fixture[] => {
    const pool = index + 1
    const [a, b, c, d] = teams as [number, number, number, number | undefined]
    if (number === 1) {
      return [
        { teamA: a, teamB: b, pool, stage: 'OPENING' },
        ...(d === undefined ? [] : [{ teamA: c, teamB: d, pool, stage: 'OPENING' } as const])
      ]
    }
    if (number === 2) {
      const first = partiesOfPool(state, pool, 'OPENING')
      const [one, two] = first
      if (!one || one.winner === null) return []
      if (!two || two.winner === null) return [{ teamA: one.winner, teamB: c, pool, stage: 'WINNERS' }]
      return [
        { teamA: one.winner, teamB: two.winner, pool, stage: 'WINNERS' },
        { teamA: loserOf(one), teamB: loserOf(two), pool, stage: 'LOSERS' }
      ]
    }
    const winners = poolParty(state, pool, 'WINNERS')
    const losers = poolParty(state, pool, 'LOSERS') ?? partiesOfPool(state, pool, 'OPENING')[0]
    if (!winners || !losers || losers.winner === null) return []
    const saved = losers.stage === 'LOSERS' ? losers.winner : loserOf(losers)
    return [{ teamA: loserOf(winners), teamB: saved, pool, stage: 'BARRAGE' }]
  })
  const order: PoolStage[] = ['OPENING', 'WINNERS', 'LOSERS', 'BARRAGE']
  return fixtures.sort((x, y) => order.indexOf(x.stage as PoolStage) - order.indexOf(y.stage as PoolStage) || (x.pool ?? 0) - (y.pool ?? 0))
}

function partiesOfPool(state: ContestState, pool: number, stage: PoolStage): Party[] {
  return state.rounds.flatMap((round) => round.parties).filter((party) => party.pool === pool && party.stage === stage)
}

export interface PoolStanding {
  /** Équipes qualifiées : la première a gagné ses parties, la seconde sort du barrage. */
  first: number | null
  second: number | null
  /** Équipes éliminées de la poule, la mieux placée d'abord. */
  out: number[]
}

export function poolStanding(state: ContestState, pool: number): PoolStanding {
  const winners = poolParty(state, pool, 'WINNERS')
  const losers = poolParty(state, pool, 'LOSERS')
  const barrage = poolParty(state, pool, 'BARRAGE')
  return {
    first: winners?.winner ?? null,
    second: barrage?.winner ?? null,
    out: [...(barrage && barrage.winner !== null ? [loserOf(barrage)] : []), ...(losers && losers.winner !== null ? [loserOf(losers)] : [])]
  }
}

export function poolOf(state: ContestState, teamId: number): number | null {
  const index = state.pools.findIndex((teams) => teams.includes(teamId))
  return index < 0 ? null : index + 1
}

/** Les poules sont finies : toutes les équipes savent si elles sont qualifiées. */
export function poolsComplete(state: ContestState): boolean {
  return state.pools.length > 0 && state.pools.every((_, index) => poolStanding(state, index + 1).second !== null)
}

const BRACKETS: readonly Bracket[] = ['A', 'B']

/** Tableaux de la phase finale : le concours A, et le concours B s'il est prévu. */
export function bracketsOf(state: ContestState): readonly Bracket[] {
  return state.configuration.consolation ? BRACKETS : ['A']
}

/** Équipes engagées dans un tableau, celles qui jouent un éventuel cadrage d'abord. */
function entrantsOf(state: ContestState, bracket: Bracket): number[][] {
  const standings = state.pools.map((_, index) => poolStanding(state, index + 1))
  const known = (ids: (number | null | undefined)[]): number[] => ids.filter((id): id is number => id !== null && id !== undefined)
  if (bracket === 'A') return [known(standings.map((pool) => pool.second)), known(standings.map((pool) => pool.first))]
  return [known(standings.map((pool) => pool.out[1])), known(standings.map((pool) => pool.out[0]))]
}

const knockoutParties = (state: ContestState, bracket: Bracket): Party[] =>
  state.rounds.flatMap((round) => round.parties).filter((party) => party.bracket === bracket)

/** Équipes encore en course dans un tableau. */
export function aliveIn(state: ContestState, bracket: Bracket): number[] {
  if (!poolsComplete(state)) return []
  const beaten = new Set(knockoutParties(state, bracket).filter((party) => party.winner !== null).map(loserOf))
  return entrantsOf(state, bracket)
    .flat()
    .filter((id) => !beaten.has(id))
}

export function championOf(state: ContestState, bracket: Bracket): number | null {
  const alive = aliveIn(state, bracket)
  return alive.length === 1 ? (alive[0] ?? null) : null
}

/** L'équipe ne jouera plus : ni qualifiée, ni reprise au concours B, ou battue en phase finale. */
export function isEliminated(state: ContestState, teamId: number): boolean {
  if (poolsComplete(state)) return !bracketsOf(state).some((bracket) => aliveIn(state, bracket).includes(teamId))
  return !state.configuration.consolation && state.pools.some((_, index) => poolStanding(state, index + 1).out.includes(teamId))
}

/** Le concours avec poules est allé jusqu'au bout : une seule équipe reste dans chaque tableau. */
export function knockoutComplete(state: ContestState): boolean {
  return poolsComplete(state) && bracketsOf(state).every((bracket) => championOf(state, bracket) !== null)
}

/**
 * Rencontres du prochain tour d'un tableau. Si le nombre d'équipes n'est pas 2, 4, 8, 16…, un cadrage
 * élimine juste ce qu'il faut : les secondes de poule le jouent d'abord. Le tirage est au hasard, en évitant
 * autant que possible que deux équipes d'une même poule se retrouvent.
 */
function knockoutFixtures(state: ContestState, bracket: Bracket, rng: Rng): Fixture[] {
  const alive = new Set(aliveIn(state, bracket))
  if (alive.size < 2) return []
  const seeded = entrantsOf(state, bracket).flatMap((group) => shuffle(group.filter((id) => alive.has(id)), rng))
  const target = 2 ** Math.floor(Math.log2(seeded.length))
  const playing = seeded.length === target ? shuffle(seeded, rng) : shuffle(seeded.slice(0, (seeded.length - target) * 2), rng)
  const met = meetingsOf(state.rounds)
  const meetings = (a: number, b: number): number => met(a, b) + (poolOf(state, a) === poolOf(state, b) ? 1 : 0)
  return pairTeams(playing, [], meetings).pairs.map(([teamA, teamB]) => ({ teamA, teamB, bracket }))
}

/** Rencontres du tour qui suit le dernier joué. */
export function nextFixtures(state: ContestState, rng: Rng): Fixture[] {
  const number = state.rounds.length + 1
  if (number <= 3) return poolFixtures(state, number)
  return bracketsOf(state).flatMap((bracket) => knockoutFixtures(state, bracket, rng))
}

/** Étape d'un tour de phase finale : le nombre d'équipes restantes la nomme (8 : quarts de finale), 0 : cadrage. */
export function knockoutSize(state: ContestState, bracket: Bracket, round: number): number {
  const before: ContestState = { ...state, rounds: state.rounds.filter((other) => other.number < round) }
  const teams = aliveIn(before, bracket).length
  return Number.isInteger(Math.log2(teams)) ? teams : 0
}

/** Groupes de parties d'un tour, dans l'ordre d'affichage : par étape de poule, ou par tableau. */
export function sectionsOf(round: Round): { stage?: PoolStage; bracket?: Bracket; parties: Party[] }[] {
  const sections: { stage?: PoolStage; bracket?: Bracket; parties: Party[] }[] = []
  for (const party of round.parties) {
    const last = sections.at(-1)
    if (last && last.stage === party.stage && last.bracket === party.bracket) last.parties.push(party)
    else sections.push({ stage: party.stage, bracket: party.bracket, parties: [party] })
  }
  return sections
}

/**
 * Parcours d'une équipe, pour le classement : le concours A avant le concours B, puis la plus avancée.
 * Une équipe encore en course passe devant celles qui sont éliminées.
 */
export function progressOf(state: ContestState): Map<number, { group: number; reached: number }> {
  const progress = new Map<number, { group: number; reached: number }>()
  if (!poolsComplete(state)) return progress
  for (const [group, bracket] of BRACKETS.entries()) {
    for (const id of entrantsOf(state, bracket).flat()) progress.set(id, { group, reached: Number.MAX_SAFE_INTEGER })
    for (const party of knockoutParties(state, bracket)) {
      if (party.winner !== null) progress.set(loserOf(party), { group, reached: party.round })
    }
  }
  return progress
}
