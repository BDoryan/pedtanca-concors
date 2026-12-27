import type { ContestFile } from '@engine/index'
import { API_URL } from '@shared/cloud'
import { parseContestFile } from '@shared/contestFile'

const base = `${import.meta.env.VITE_API_URL || API_URL}/compte/suivre`
const TIMEOUT = 15_000

export interface PublicView {
  version: string
  names: boolean
  /** null : l'organisateur n'a encore rien publié. */
  file: ContestFile | null
  /** Clé des notifications ; null : elles ne sont pas disponibles. */
  pushKey: string | null
}
export type Answer = { kind: 'view'; view: PublicView } | { kind: 'same' } | { kind: 'stopped' } | { kind: 'outdated' } | { kind: 'offline' }

/** `known` : version déjà affichée. Aucun cookie n'est envoyé : la page ne sait pas qui la regarde. */
export async function readContest(code: string, known: string | null): Promise<Answer> {
  try {
    const query = known === null ? '' : `?depuis=${known}`
    const response = await fetch(`${base}/${encodeURIComponent(code)}${query}`, { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT) })
    if (response.status === 404) return { kind: 'stopped' }
    if (!response.ok) return { kind: 'offline' }
    const data = (await response.json()) as { version: string; noms: boolean; vue: unknown; cle: string | null }
    if (known !== null && data.version === known) return { kind: 'same' }
    let file: ContestFile | null = null
    try {
      if (data.vue) file = parseContestFile(JSON.stringify(data.vue))
    } catch {
      return { kind: 'outdated' }
    }
    return { kind: 'view', view: { version: data.version, names: data.noms, file, pushKey: data.cle } }
  } catch {
    return { kind: 'offline' }
  }
}

/** Équipes pour lesquelles prévenir ce téléphone ; aucune : il est oublié. */
export async function subscribe(code: string, subscription: PushSubscription, teams: number[]): Promise<boolean> {
  try {
    const { endpoint, keys } = subscription.toJSON()
    const response = await fetch(`${base}/${encodeURIComponent(code)}/abonnement`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ abonnement: { endpoint, keys }, equipes: teams }),
      credentials: 'omit',
      signal: AbortSignal.timeout(TIMEOUT)
    })
    return response.ok
  } catch {
    return false
  }
}
