import { gunzipSync } from 'node:zlib'
import type { ContestFile } from '../src/engine'

interface PublishedView {
  revision: number
  noms: boolean
  vue: ContestFile
  annonces: { equipe: number; cle: string; titre: string; texte: string }[]
}
interface Follow {
  code: string
  noms: boolean
  revision: number
  vue: ContestFile | null
  annonces: PublishedView['annonces']
}

type Entry = { revision: number; contest: ContestFile | null }

/** Fausse API PedTanca, en mémoire : mêmes réponses que `/auth` et `/compte/concours` (dépôt pedtanca-api). */
export class FakeCloudApi {
  readonly contests = new Map<string, Entry>()
  readonly calls: string[] = []
  /** Suivis sur téléphone, par compte et concours, comme les concours. */
  readonly follows = new Map<string, Follow>()
  /** Téléphones abonnés : équipes par adresse. */
  readonly subscriptions = new Map<string, number[]>()
  pushKey: string | null = null
  private codes = 0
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
    if (route.startsWith('/compte/suivre/')) return this.follow(method, route.split('/')[3]!, query, body)
    if (!user) return { status: 401, data: null }
    if (call === 'GET /compte/suivis') {
      const prefix = this.key('')
      const suivis = [...this.follows]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, { code, noms, revision }]) => ({ concours: key.slice(prefix.length), code, noms, revision }))
      return { status: 200, data: { suivis } }
    }
    const [, contest, view] = /^\/compte\/concours\/([^/]+)\/suivi(\/vue)?$/.exec(route) ?? []
    if (contest) return this.organise(method, contest, view !== undefined, body)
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
    this.follows.delete(this.key(id))
    return { status: 200, data: { revision: revision + 1 } }
  }

  /** Côté organisateur : activer, régler, arrêter, publier. */
  private organise(method: string, id: string, view: boolean, body: unknown): { status: number; data: unknown } {
    const key = this.key(id)
    const current = this.follows.get(key)
    if (method === 'DELETE') {
      this.follows.delete(key)
      return { status: 200, data: { ok: true } }
    }
    if (view) {
      const { revision, noms, vue, annonces } = body as PublishedView
      if (!current) return { status: 404, data: null }
      if (current.noms !== noms) return { status: 409, data: null }
      if (revision > current.revision) Object.assign(current, { revision, vue, annonces })
      return { status: 200, data: { revision } }
    }
    if (!this.contests.get(key)?.contest) return { status: 404, data: null }
    const { noms } = body as { noms: boolean }
    const next = current?.noms === noms ? current : { code: current?.code ?? `CODE${String(++this.codes).padStart(8, '2')}`, noms, revision: 0, vue: null, annonces: [] }
    this.follows.set(key, next)
    return { status: 200, data: { concours: id, code: next.code, noms, revision: next.revision } }
  }

  /** Page publique : aucune connexion. */
  private follow(method: string, code: string, query: string | undefined, body: unknown): { status: number; data: unknown } {
    const found = [...this.follows.values()].find((entry) => entry.code === code)
    if (!found) return { status: 404, data: null }
    if (method === 'PUT') {
      const { abonnement, equipes } = body as { abonnement: { endpoint: string }; equipes: number[] }
      if (equipes.length > 0) this.subscriptions.set(abonnement.endpoint, equipes)
      else this.subscriptions.delete(abonnement.endpoint)
      return { status: 200, data: { equipes } }
    }
    const version = `${found.revision}${found.noms ? '-noms' : ''}`
    const known = new URLSearchParams(query).get('depuis') === version
    return { status: 200, data: { version, noms: found.noms, vue: known ? null : found.vue, cle: this.pushKey } }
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
