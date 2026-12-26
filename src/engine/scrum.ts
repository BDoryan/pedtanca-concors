import { FORMATION_SIZE, type ContestConfiguration, type Formation } from './configuration'
import { randomInt, shuffle, type Rng } from './rng'
import type { ContestState, Team } from './types'

/** Joueurs nécessaires pour une mêlée : de quoi former quatre équipes de deux. */
export const MINIMUM_SCRUM_PLAYERS = 8

/** Joueurs nécessaires pour que la mêlée forme au moins ce nombre d'équipes. */
export function scrumPlayersFor(teams: number, formation: Formation): number {
  let players = MINIMUM_SCRUM_PLAYERS
  while (scrumTeamSizes(players, formation).length < teams) players++
  return players
}

export function isScrum(configuration: ContestConfiguration): boolean {
  return configuration.composition !== 'SELECTION'
}

/**
 * Mêlée dont les équipes ne sont pas encore tirées : chaque « équipe » de l'état est alors
 * un joueur inscrit seul, et son numéro est un numéro d'inscription.
 */
export function registersPlayers(state: ContestState): boolean {
  return isScrum(state.configuration) && (state.status === 'WAITING' || state.status === 'READY')
}

/**
 * Taille des équipes d'une mêlée, les équipes d'appoint en dernier. Leur nombre est toujours pair,
 * pour que personne ne soit exempté : des triplettes complètent les doublettes, et l'inverse.
 */
export function scrumTeamSizes(players: number, formation: Formation): number[] {
  if (players < MINIMUM_SCRUM_PLAYERS) return []
  const size = FORMATION_SIZE[formation]
  const extraSize = size === 2 ? 3 : 2
  // Doublettes : le plus d'équipes possible. Triplettes : le moins possible.
  const teams = size === 2 ? Math.floor(players / 4) * 2 : Math.ceil(players / 6) * 2
  const extras = Math.abs(players - teams * size)
  return Array.from({ length: teams }, (_, index) => (index < teams - extras ? size : extraSize))
}

/** Tire les équipes au sort parmi les joueurs inscrits, numérotées à partir de 1. */
export function drawScrumTeams(entrants: readonly Team[], formation: Formation, rng: Rng): Team[] {
  const players = shuffle(
    entrants.flatMap((entrant) => entrant.players),
    rng
  )
  let from = 0
  return scrumTeamSizes(players.length, formation).map((size, index) => {
    const team = { id: index + 1, players: players.slice(from, from + size) }
    from += size
    return team
  })
}

// ---------------------------------------------------------------------------
// Mêlée tournante : de nouvelles équipes à chaque tour
// ---------------------------------------------------------------------------

/** Joueurs nécessaires pour tirer un tour, si des joueurs s'en vont pendant le concours. */
export const MINIMUM_ROTATING_PLAYERS = 4

/** Nombre d'échanges essayés au plus pour séparer les joueurs qui ont déjà joué ensemble. */
const SWAP_LIMIT = 5_000

/** Rejouer avec un ancien partenaire est bien plus gênant que retrouver un ancien adversaire. */
const PARTNER_WEIGHT = 10

export function isRotating(configuration: ContestConfiguration): boolean {
  return configuration.composition === 'ROTATING_SCRUM'
}

/** Les inscrits sont des joueurs, pas des équipes : mêlée pas encore tirée, ou mêlée tournante. */
export function entersPlayers(state: ContestState): boolean {
  return registersPlayers(state) || isRotating(state.configuration)
}

/** Inscrits du concours : ses équipes, ou ses joueurs tant que (ou si) les équipes ne durent pas. */
export function entriesOf(state: ContestState): Team[] {
  return state.entrants.length > 0 ? state.entrants : state.teams
}

export function findEntry(state: ContestState, id: number): Team | undefined {
  return entriesOf(state).find((entry) => entry.id === id)
}

/** Équipes dans lesquelles un inscrit a joué : la sienne, ou une par tour à la mêlée tournante. */
export function teamsOfEntry(state: ContestState, id: number): Team[] {
  const player = state.entrants.find((entrant) => entrant.id === id)?.players[0]
  if (player === undefined) return state.teams.filter((team) => team.id === id)
  return state.teams.filter((team) => team.players.includes(player))
}

/** Rencontres face à face dans une partie, pour compter qui a déjà joué avec ou contre qui. */
class Encounters {
  private readonly counts = new Map<string, number>()

  private key(a: string, b: string): string {
    return a < b ? `${a}\n${b}` : `${b}\n${a}`
  }

  add(a: string, b: string): void {
    const key = this.key(a, b)
    this.counts.set(key, (this.counts.get(key) ?? 0) + 1)
  }

  of(a: string, b: string): number {
    return this.counts.get(this.key(a, b)) ?? 0
  }
}

/** Tailles des équipes d'un tour. À 7 joueurs seulement, aucun nombre pair d'équipes n'est possible : une est exemptée. */
function roundSizes(players: number, formation: Formation): { sizes: number[]; bye: number } {
  if (players >= MINIMUM_SCRUM_PLAYERS) return { sizes: scrumTeamSizes(players, formation), bye: 0 }
  if (players === 7) return { sizes: [2, 3], bye: 2 }
  return { sizes: players === 4 ? [2, 2] : players === 5 ? [2, 3] : [3, 3], bye: 0 }
}

/**
 * Tire les équipes d'un tour de mêlée tournante. L'équipe 1 joue contre la 2, la 3 contre la 4…
 * Le tirage est au hasard, puis des joueurs sont échangés pour éviter de remettre ensemble d'anciens
 * partenaires et, autant que possible, de retrouver les mêmes adversaires.
 */
export function drawRotatingTeams(
  state: ContestState,
  round: number,
  rng: Rng
): { teams: Team[]; pairs: [number, number][]; bye: number | null } {
  const active = state.entrants.filter((entrant) => entrant.withdrawnRound === undefined).flatMap((entrant) => entrant.players)
  const { sizes, bye } = roundSizes(active.length, state.configuration.formation)
  let order = shuffle(active, rng)

  const partners = new Encounters()
  const opponents = new Encounters()
  const byes = new Map<string, number>()
  for (const past of state.rounds) {
    const players = (id: number): string[] => state.teams.find((team) => team.id === id)?.players ?? []
    const join = (team: string[]): void => team.forEach((a, i) => team.slice(i + 1).forEach((b) => partners.add(a, b)))
    for (const party of past.parties) {
      const [a, b] = [players(party.teamA), players(party.teamB)]
      join(a)
      join(b)
      for (const one of a) for (const other of b) opponents.add(one, other)
    }
    if (past.bye !== null) {
      join(players(past.bye))
      for (const player of players(past.bye)) byes.set(player, (byes.get(player) ?? 0) + 1)
    }
  }

  // Équipe exemptée : les joueurs qui l'ont été le moins souvent.
  const exempt = bye > 0 ? [...order].sort((a, b) => (byes.get(a) ?? 0) - (byes.get(b) ?? 0)).slice(0, bye) : []
  order = order.filter((player) => !exempt.includes(player))

  // Place de chaque joueur : son équipe, et sa partie (deux équipes de suite).
  const teamAt = sizes.flatMap((size, team) => Array.from({ length: size }, () => team))
  const partyAt = teamAt.map((team) => Math.floor(team / 2))
  const placesOf: number[][] = []
  partyAt.forEach((party, place) => (placesOf[party] ??= []).push(place))
  const cost = (party: number): number => {
    const places = placesOf[party] ?? []
    let total = 0
    for (let i = 0; i < places.length; i++) {
      for (let j = i + 1; j < places.length; j++) {
        const [p, q] = [places[i] as number, places[j] as number]
        const [a, b] = [order[p] as string, order[q] as string]
        total += teamAt[p] === teamAt[q] ? PARTNER_WEIGHT * partners.of(a, b) : opponents.of(a, b)
      }
    }
    return total
  }
  const costs = placesOf.map((_, party) => cost(party))
  for (let attempt = 0; attempt < SWAP_LIMIT; attempt++) {
    const troubled = costs.flatMap((value, party) => (value > 0 ? [party] : []))
    if (troubled.length === 0) break
    const party = troubled[randomInt(rng, troubled.length)] as number
    const places = placesOf[party] as number[]
    const from = places[randomInt(rng, places.length)] as number
    const to = randomInt(rng, order.length)
    if (teamAt[from] === teamAt[to]) continue
    const other = partyAt[to] as number
    const before = (costs[party] as number) + (other === party ? 0 : (costs[other] as number))
    const swap = (): void => {
      const moved = order[from] as string
      order[from] = order[to] as string
      order[to] = moved
    }
    swap()
    const after = cost(party) + (other === party ? 0 : cost(other))
    // À égalité, l'échange est gardé : il permet de sortir d'une impasse.
    if (after > before) swap()
    else {
      costs[party] = cost(party)
      costs[other] = cost(other)
    }
  }

  const teams = [...sizes.map((_, team) => order.filter((_player, place) => teamAt[place] === team)), ...(exempt.length ? [exempt] : [])].map(
    (players, index): Team => ({ id: state.nextTeamId + index, players, round, number: index + 1 })
  )
  const pairs: [number, number][] = []
  for (let i = 0; i + 1 < sizes.length; i += 2) pairs.push([(teams[i] as Team).id, (teams[i + 1] as Team).id])
  return { teams, pairs, bye: exempt.length ? (teams.at(-1) as Team).id : null }
}
