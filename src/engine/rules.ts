import { concededPoints, winningPoints, type ContestConfiguration } from './configuration'
import { hasPools, MINIMUM_POOL_TEAMS } from './pools'
import { isScrum, scrumPlayersFor } from './scrum'
import type { ContestState } from './types'

/**
 * Un « règlement » bloque le démarrage ; une « condition » avertit et laisse continuer.
 */
export interface RuleResponse {
  type: 'REGULATION' | 'CONDITION'
  key: string
  params?: Record<string, string>
}

export const MINIMUM_TEAMS = 4

/** Inscriptions nécessaires pour démarrer : des équipes, ou des joueurs à la mêlée. */
export function minimumEntries(configuration: ContestConfiguration): number {
  const teams = hasPools(configuration) ? MINIMUM_POOL_TEAMS : MINIMUM_TEAMS
  return isScrum(configuration) ? scrumPlayersFor(teams, configuration.formation) : teams
}

/** Contrôles avant démarrage. */
export function checkStart(state: ContestState): RuleResponse[] {
  const responses: RuleResponse[] = []
  if (isScrum(state.configuration)) {
    // Mêlée : le tirage forme toujours un nombre pair d'équipes, personne n'est exempté.
    const minimum = minimumEntries(state.configuration)
    if (state.teams.length < minimum) {
      responses.push({ type: 'REGULATION', key: 'scrum_minimum_players', params: { minimum: String(minimum) } })
    }
    return responses
  }
  const teams = state.teams.length
  if (hasPools(state.configuration)) {
    // Un nombre impair ne gêne pas : il y a simplement des poules de trois.
    if (teams < MINIMUM_POOL_TEAMS) {
      responses.push({ type: 'REGULATION', key: 'pools_minimum_teams', params: { minimum: String(MINIMUM_POOL_TEAMS) } })
    }
    return responses
  }
  if (teams < MINIMUM_TEAMS) {
    responses.push({ type: 'REGULATION', key: 'framing_rules_four_teams_minumum' })
  }
  if (teams % 2 !== 0) {
    responses.push({ type: 'CONDITION', key: 'framing_no_limit_impair_composition', params: { win: String(winningPoints(state.configuration)), lose: String(concededPoints(state.configuration)) } })
  }
  return responses
}
