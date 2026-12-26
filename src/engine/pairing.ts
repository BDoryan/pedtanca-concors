import type { Round } from './types'

/** Nombre d'essais au plus pour chercher un tirage sans revanche : le tirage reste immédiat, même à 512 équipes. */
const SEARCH_LIMIT = 20_000

/** Nombre de fois où deux équipes se sont déjà rencontrées. */
export type Meetings = (a: number, b: number) => number

export function meetingsOf(rounds: readonly Round[]): Meetings {
  const counts = new Map<string, number>()
  const key = (a: number, b: number): string => (a < b ? `${a}-${b}` : `${b}-${a}`)
  for (const round of rounds) {
    for (const party of round.parties) {
      const k = key(party.teamA, party.teamB)
      counts.set(k, (counts.get(k) ?? 0) + 1)
    }
  }
  return (a, b) => counts.get(key(a, b)) ?? 0
}

/**
 * Apparie les équipes dans l'ordre du classement, sans revanche : chaque équipe reçoit la mieux classée
 * de celles qu'elle n'a pas encore rencontrées, en revenant en arrière si la fin du tableau est bloquée.
 * Renvoie null si aucun tirage sans revanche n'existe (ou n'est trouvé dans la limite d'essais).
 */
function pairWithoutRematch(order: readonly number[], meetings: Meetings, budget: { left: number }): [number, number][] | null {
  const used = new Array<boolean>(order.length).fill(false)
  const pairs: [number, number][] = []
  const search = (from: number): boolean => {
    let first = from
    while (first < order.length && used[first]) first++
    if (first >= order.length) return true
    used[first] = true
    for (let second = first + 1; second < order.length; second++) {
      if (used[second] || meetings(order[first] as number, order[second] as number) > 0) continue
      if (budget.left-- <= 0) break
      used[second] = true
      pairs.push([order[first] as number, order[second] as number])
      if (search(first + 1)) return true
      pairs.pop()
      used[second] = false
    }
    used[first] = false
    return false
  }
  return search(0) ? pairs : null
}

/**
 * Quand les revanches sont inévitables : on part des équipes voisines au classement,
 * puis on échange des adversaires tant que cela diminue le nombre de rencontres déjà jouées.
 */
function pairWithFewestRematches(order: readonly number[], meetings: Meetings): [number, number][] {
  const pairs: [number, number][] = []
  for (let i = 0; i + 1 < order.length; i += 2) pairs.push([order[i] as number, order[i + 1] as number])
  let improved = true
  while (improved) {
    improved = false
    for (let i = 0; i < pairs.length; i++) {
      for (let j = i + 1; j < pairs.length; j++) {
        const [a, b] = pairs[i] as [number, number]
        const [c, d] = pairs[j] as [number, number]
        const current = meetings(a, b) + meetings(c, d)
        if (current === 0) continue
        if (meetings(a, c) + meetings(b, d) < current) {
          pairs[i] = [a, c]
          pairs[j] = [b, d]
          improved = true
        } else if (meetings(a, d) + meetings(b, c) < current) {
          pairs[i] = [a, d]
          pairs[j] = [b, c]
          improved = true
        }
      }
    }
  }
  return pairs
}

/**
 * Tirage d'un tour en évitant les revanches. `byes` : équipes qui peuvent être exemptées, dans l'ordre
 * de préférence (vide si le nombre d'équipes est pair). La première qui permet un tirage sans revanche est retenue.
 */
export function pairTeams(
  order: readonly number[],
  byes: readonly number[],
  meetings: Meetings
): { bye: number | null; pairs: [number, number][] } {
  const budget = { left: SEARCH_LIMIT }
  const candidates: (number | null)[] = byes.length > 0 ? [...byes] : [null]
  const without = (bye: number | null): number[] => order.filter((id) => id !== bye)
  for (const bye of candidates) {
    const pairs = pairWithoutRematch(without(bye), meetings, budget)
    if (pairs) return { bye, pairs }
    if (budget.left <= 0) break
  }
  const bye = candidates[0] ?? null
  return { bye, pairs: pairWithFewestRematches(without(bye), meetings) }
}
