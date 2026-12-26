import { FORMATION_SIZE, type ContestConfiguration, type Formation } from './configuration'
import { shuffle, type Rng } from './rng'
import type { ContestState, Team } from './types'

/** Joueurs nécessaires pour une mêlée : de quoi former quatre équipes de deux. */
export const MINIMUM_SCRUM_PLAYERS = 8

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
