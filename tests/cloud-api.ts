import { gunzipSync } from 'node:zlib'
import type { ContestFile } from '../src/engine'

type Entry = { revision: number; contest: ContestFile | null }

/** Fausse API PedTanca, en mémoire : mêmes réponses que `/auth` et `/compte/concours` (dépôt pedtanca-api). */
export class FakeCloudApi {
  readonly contests = new Map<string, Entry>()
  readonly calls: string[] = []
  readonly users = new Map([
    ['club@exemple.fr', 'u-club'],
    ['autre@exemple.fr', 'u-autre']
  ])
  /** Personne connectée (le cookie du navigateur, en plus simple). */
  session: string | null = null
  /** Prénom et nom du compte, changés sur le site. */
  name = 'Camille Robert'
  /** Coupure d'internet simulée : appels qui ne reçoivent pas de réponse. */
  down: (call: string) => boolean = () => false

  private key(id: string): string {
    return `${this.users.get(this.session!)}/${id}`
  }

  /** Concours du compte connecté, supprimés exclus. */
  stored(): ContestFile[] {
    const prefix = this.key('')
    return [...this.contests].flatMap(([key, entry]) => (key.startsWith(prefix) && entry.contest ? [entry.contest] : []))
  }

  handle(method: string, path: string, body?: unknown): { status: number; data: unknown } {
    const [route = '', query] = path.split('?')
    const call = `${method} ${route}`
    this.calls.push(call)
    if (this.down(call)) return { status: 0, data: null }
    const user = this.session && { id: this.users.get(this.session)!, email: this.session, name: this.name }
    if (call === 'POST /auth/sign-in/email') {
      const { email, password } = body as { email: string; password: string }
      if (!this.users.has(email) || password !== 'une-boule-pres-du-but') {
        return { status: 401, data: { code: 'INVALID_EMAIL_OR_PASSWORD' } }
      }
      this.session = email
      return { status: 200, data: { user: { id: this.users.get(email), email, name: this.name } } }
    }
    if (call === 'POST /auth/sign-out') {
      this.session = null
      return { status: 200, data: { success: true } }
    }
    if (call === 'GET /auth/get-session') return { status: 200, data: user ? { user } : null }
    if (!user) return { status: 401, data: null }
    if (call === 'GET /compte/concours') {
      const prefix = this.key('')
      const concours = [...this.contests]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, entry]) => ({ id: key.slice(prefix.length), revision: entry.revision, supprime: entry.contest === null }))
      return { status: 200, data: { concours } }
    }
    const id = route.replace('/compte/concours/', '')
    const entry = this.contests.get(this.key(id))
    const conflict = { status: 409, data: { code: 'CONFLIT' } }
    if (method === 'GET') {
      return entry?.contest ? { status: 200, data: { revision: entry.revision, concours: entry.contest } } : { status: 404, data: null }
    }
    if (method === 'PUT') {
      const { revision, concours } = body as { revision: number; concours: ContestFile }
      if ((entry?.revision ?? 0) !== revision) return conflict
      this.contests.set(this.key(id), { revision: revision + 1, contest: concours })
      return { status: 200, data: { revision: revision + 1 } }
    }
    const revision = Number(new URLSearchParams(query).get('revision'))
    if (!entry?.contest || entry.revision !== revision) return conflict
    this.contests.set(this.key(id), { revision: revision + 1, contest: null })
    return { status: 200, data: { revision: revision + 1 } }
  }

  /** Contrôle d'origine (CORS), comme la vraie API. */
  static headers(origin: string | undefined): Record<string, string> {
    return {
      'Access-Control-Allow-Origin': origin ?? 'null',
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Methods': 'GET,HEAD,PUT,PATCH,POST,DELETE',
      'Access-Control-Allow-Headers': 'content-type,content-encoding'
    }
  }

  /** Corps d'une vraie requête, compressé ou non. */
  static body(content: Buffer | null, encoding?: string): unknown {
    if (!content?.length) return undefined
    return JSON.parse((encoding === 'gzip' ? gunzipSync(content) : content).toString())
  }
}
