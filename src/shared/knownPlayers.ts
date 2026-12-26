import { replay, type ContestFile } from '../engine'

/** Nombre de lettres à partir duquel on propose des noms, et nombre de noms proposés. */
const MIN_LETTERS = 2
const MAX_SUGGESTIONS = 5

/** Pour comparer deux noms : ni majuscules, ni accents, ni espaces en trop. */
export function normalizeName(name: string): string {
  return name.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ')
}

const cache = new WeakMap<ContestFile, string[]>()

/**
 * Joueurs inscrits à la main dans un concours. Les noms fictifs de la simulation, et les inscriptions
 * retirées ou annulées (souvent des fautes de frappe), n'en font pas partie.
 */
function registeredPlayers(file: ContestFile): string[] {
  const cached = cache.get(file)
  if (cached) return cached
  const typed = new Set(
    file.actions.flatMap((action) => (action.type === 'addTeam' || action.type === 'addLateTeam' ? action.players.map(normalizeName) : []))
  )
  let players: string[] = []
  if (typed.size > 0) {
    const state = replay(file)
    players = [...state.teams, ...state.entrants].flatMap((entry) => entry.players).filter((name) => typed.has(normalizeName(name)))
  }
  cache.set(file, players)
  return players
}

export interface KnownPlayer {
  name: string
  key: string
  /** Nombre de concours où ce joueur est venu. */
  contests: number
}

/** Joueurs des autres concours enregistrés sur l'appareil (du plus récent au plus ancien), les plus assidus d'abord. */
export function knownPlayers(contests: ContestFile[], currentId: string): KnownPlayer[] {
  const known = new Map<string, KnownPlayer>()
  for (const file of contests) {
    if (file.id === currentId) continue
    const names = new Map(registeredPlayers(file).map((name) => [normalizeName(name), name]))
    for (const [key, name] of names) {
      const player = known.get(key)
      if (player) player.contests++
      else known.set(key, { name, key, contests: 1 })
    }
  }
  return [...known.values()].sort((a, b) => b.contests - a.contests || a.name.localeCompare(b.name, 'fr'))
}

/** Noms à proposer pour ce qui est tapé : chaque mot tapé doit commencer un mot du nom, dans n'importe quel ordre. */
export function suggestPlayers(known: KnownPlayer[], typed: string, taken: string[]): string[] {
  const query = normalizeName(typed)
  if (query.length < MIN_LETTERS) return []
  const used = new Set(taken.map(normalizeName))
  const words = query.split(' ')
  return known
    .filter(({ key }) => key !== query && !used.has(key) && words.every((word) => key.split(/[ -]/).some((part) => part.startsWith(word)) || key.startsWith(word)))
    .slice(0, MAX_SUGGESTIONS)
    .map(({ name }) => name)
}
