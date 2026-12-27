/** Équipes suivies, gardées sur le téléphone, et dans l'adresse pour l'écran d'accueil de l'iPhone, qui a sa propre mémoire. */
export interface Choice {
  teams: number[]
  notifications: boolean
}
export const MAX_TEAMS = 20

const parse = (text: string | null): number[] =>
  [...new Set((text ?? '').split(',').map(Number))].filter((id) => Number.isInteger(id) && id > 0).slice(0, MAX_TEAMS)

const key = (code: string) => `concors:suivi:${code}`

export function readChoice(code: string): Choice {
  try {
    const saved = JSON.parse(localStorage.getItem(key(code)) ?? 'null') as { teams?: unknown; notifications?: unknown } | null
    if (saved) return { teams: parse(String(saved.teams)), notifications: saved.notifications === true }
  } catch {
    // Mémoire indisponible ou illisible : reste l'adresse.
  }
  return { teams: parse(new URLSearchParams(location.search).get('e')), notifications: false }
}

export function saveChoice(code: string, choice: Choice): void {
  try {
    localStorage.setItem(key(code), JSON.stringify(choice))
  } catch {
    // Mémoire indisponible : le choix reste dans l'adresse.
  }
  const url = new URL(location.href)
  if (choice.teams.length > 0) url.searchParams.set('e', choice.teams.join(','))
  else url.searchParams.delete('e')
  history.replaceState(null, '', url)
}
