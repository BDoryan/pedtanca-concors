/** Équipes suivies, gardées sur le téléphone, et dans l'adresse pour l'écran d'accueil de l'iPhone, qui a sa propre mémoire. */
export interface Choice {
  teams: number[]
  notifications: boolean
  /** L'explication du début a été lue. */
  welcomed: boolean
  /** « Voulez-vous être prévenu ? » a reçu une réponse : on ne repose pas la question. */
  asked: boolean
}
export const MAX_TEAMS = 20

const parse = (text: string | null): number[] =>
  [...new Set((text ?? '').split(',').map(Number))].filter((id) => Number.isInteger(id) && id > 0).slice(0, MAX_TEAMS)

const key = (code: string) => `concors:suivi:${code}`

export function readChoice(code: string): Choice {
  try {
    const saved = JSON.parse(localStorage.getItem(key(code)) ?? 'null') as Record<keyof Choice, unknown> | null
    if (saved) {
      const teams = parse(String(saved.teams))
      return { teams, notifications: saved.notifications === true, welcomed: saved.welcomed === true || teams.length > 0, asked: saved.asked === true }
    }
  } catch {
    // Mémoire indisponible ou illisible : reste l'adresse.
  }
  const teams = parse(new URLSearchParams(location.search).get('e'))
  return { teams, notifications: false, welcomed: teams.length > 0, asked: false }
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
