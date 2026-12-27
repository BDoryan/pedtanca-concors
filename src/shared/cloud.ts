import type { ContestFile } from '../engine'
import type { CloudStatus, Result } from './api'
import { parseContestFile } from './contestFile'
import { announcements, publicContest } from './following'

/**
 * Copie en ligne des concours, pour qui se connecte à un compte PedTanca (facultatif).
 *
 * L'appareil garde toujours l'original et fonctionne sans internet ; le compte en reçoit une copie, que les
 * autres appareils récupèrent. Sans compte, aucune requête ne part.
 *
 * Règles, dans l'ordre :
 * - rien n'est jamais écrasé en silence : si le même concours a changé des deux côtés, on garde les deux ;
 * - un concours ne disparaît d'un appareil que s'il a été supprimé exprès sur un autre. Un concours seulement
 *   absent du compte y est renvoyé, un concours absent de l'appareil est repris du compte.
 */
export const API_URL = 'https://api.pedtanca.fr'
const TIMEOUT = 20_000
/** Une saisie en entraîne souvent une autre : on attend un peu avant d'envoyer. */
const DELAY = 2_000
const INTERVAL = 60_000

// ---------------------------------------------------------------------------
// Appels
// ---------------------------------------------------------------------------

/** `status` 0 : pas de réponse. */
export interface CloudResponse {
  status: number
  data: unknown
}
export type CloudRequest = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown) => Promise<CloudResponse>
type Fetch = (url: string, init: RequestInit) => Promise<Response>

/** Un concours est très répétitif : compressé, il pèse dix fois moins sur une connexion de téléphone. */
async function compress(text: string): Promise<ArrayBuffer | null> {
  if (typeof CompressionStream === 'undefined') return null
  return new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()
}

export function cloudRequest(base: string, send: Fetch, extra: Record<string, string> = {}): CloudRequest {
  return async (method, path, body) => {
    try {
      const headers = { ...extra }
      let content: string | ArrayBuffer | undefined
      if (body !== undefined) {
        headers['Content-Type'] = 'application/json'
        content = JSON.stringify(body)
        const small = method === 'PUT' ? await compress(content) : null
        if (small) {
          headers['Content-Encoding'] = 'gzip'
          content = small
        }
      }
      const response = await send(base + path, {
        method,
        headers,
        body: content,
        credentials: 'include',
        signal: AbortSignal.timeout(TIMEOUT)
      })
      return { status: response.status, data: await response.json().catch(() => null) }
    } catch {
      return { status: 0, data: null }
    }
  }
}

// ---------------------------------------------------------------------------
// Ce que l'appareil retient
// ---------------------------------------------------------------------------

/** Dernier état commun à l'appareil et au compte, pour un concours. */
interface CloudLink {
  /** Compte auquel ce concours est lié : il ne part jamais dans celui de quelqu'un d'autre. */
  user: string
  revision: number
  /** `updatedAt` du concours à ce moment : s'il a changé, il reste quelque chose à envoyer. */
  updatedAt: string
  /** Supprimé ici, pas encore dans le compte. */
  deleted?: boolean
}

interface CloudUser {
  id: string
  email: string
  name?: string
}

export interface CloudMemory {
  account: CloudUser | null
  links: Record<string, CloudLink>
  /** Concours suivis sur téléphone : gardés ici, pour montrer ou imprimer le QR code même sans internet. */
  shares: Record<string, Share>
}

/** Lecture et écriture immédiates : une suppression pendant un envoi n'est ainsi jamais perdue. */
export interface CloudStorage {
  read(): string | null
  write(content: string): void
}

export function readMemory(storage: CloudStorage): CloudMemory {
  try {
    const memory = JSON.parse(storage.read() ?? 'null') as CloudMemory | null
    if (memory && typeof memory.links === 'object') {
      return { account: memory.account ?? null, links: memory.links ?? {}, shares: memory.shares ?? {} }
    }
  } catch {
    // Illisible : on repart de zéro. Les concours seront comparés, jamais écrasés.
  }
  return { account: null, links: {}, shares: {} }
}

/** Concours de l'appareil. `expected` : `updatedAt` attendu ; false si le concours a changé entre-temps. */
export interface LocalContests {
  list(): Promise<ContestFile[]>
  /** `expected` null : le concours ne doit pas encore exister ici. */
  replace(file: ContestFile, expected: string | null): Promise<boolean>
  remove(id: string, expected: string): Promise<boolean>
}

// ---------------------------------------------------------------------------
// Comparaison de deux versions d'un même concours
// ---------------------------------------------------------------------------

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

function continues(longer: ContestFile, shorter: ContestFile): boolean {
  return (
    longer.actions.length >= shorter.actions.length &&
    longer.name === shorter.name &&
    same(longer.configuration, shorter.configuration) &&
    shorter.actions.every((action, index) => same(action, longer.actions[index]))
  )
}

/** Un concours est la liste de ses actions : si l'une des versions continue l'autre, elle contient déjà tout. */
export function compareContests(local: ContestFile, remote: ContestFile): 'same' | 'local' | 'remote' | 'conflict' {
  if (same(local, remote)) return 'same'
  if (continues(local, remote)) return 'local'
  if (continues(remote, local)) return 'remote'
  return 'conflict'
}

/** Seconde version d'un concours, gardée à côté de la première. */
export function contestCopy(file: ContestFile, suffix: string): ContestFile {
  return { ...file, id: crypto.randomUUID(), name: `${file.name.slice(0, 200 - suffix.length - 1)} ${suffix}` }
}

// ---------------------------------------------------------------------------
// Synchronisation
// ---------------------------------------------------------------------------

/** Arrête la synchronisation en cours ; elle reprendra d'elle-même. */
class Stop extends Error {
  constructor(readonly state: CloudStatus['state']) {
    super(state)
  }
}

interface RemoteEntry {
  id: string
  revision: number
  supprime: boolean
}

/** Concours suivi sur téléphone, tel que l'API le décrit. */
interface Share {
  concours: string
  code: string
  noms: boolean
  /** Révision du concours déjà publiée ; 0 : rien encore. */
  revision: number
}

interface CloudOptions {
  request: CloudRequest
  storage: CloudStorage
  contests: LocalContests
  /** Ajouté au nom d'une seconde version (« (autre appareil) »). */
  copySuffix: string
  onStatus(status: CloudStatus): void
  /** Une seule synchronisation à la fois, tous onglets confondus. */
  lock?<T>(task: () => Promise<T>): Promise<T>
  /** Faux quand il est inutile de vérifier (onglet caché). */
  active?(): boolean
}

const SIGN_IN_ERRORS: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'cloud_error_password',
  INVALID_EMAIL: 'cloud_error_email',
  EMAIL_NOT_VERIFIED: 'cloud_error_unverified'
}
const failure = (key: string): Result<null> => ({ ok: false, error: { key, params: {} } })
const DONE: Result<null> = { ok: true, value: null }

function userOf(response: CloudResponse): CloudUser | null {
  const user = (response.data as { user?: { id?: unknown; email?: unknown; name?: unknown } } | null)?.user
  if (typeof user?.id !== 'string' || typeof user.email !== 'string') return null
  return { id: user.id, email: user.email, name: typeof user.name === 'string' ? user.name.trim() : '' }
}

export class Cloud {
  private state: CloudStatus['state'] = 'synced'
  private suggested: string | null = null
  private elsewhere = 0
  private copies: CloudStatus['copies'] = []
  private running: Promise<void> | null = null
  private again = false
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(private readonly options: CloudOptions) {}

  get status(): CloudStatus {
    const { account, links, shares } = this.memory()
    return {
      email: account?.email ?? null,
      name: account?.name ?? '',
      state: account ? this.state : 'off',
      suggested: account ? null : this.suggested,
      elsewhere: account ? this.elsewhere : 0,
      saved: Object.fromEntries(
        Object.entries(account ? links : {})
          .filter(([, link]) => !link.deleted)
          .map(([id, link]) => [id, link.user === account?.id ? link.updatedAt : null])
      ),
      copies: this.copies,
      shares: Object.fromEntries(Object.entries(shares).map(([id, share]) => [id, { code: share.code, names: share.noms }]))
    }
  }

  start(): void {
    void this.sync()
    setInterval(() => {
      if (this.options.active?.() ?? true) void this.sync(true)
    }, INTERVAL)
  }

  /** Un concours vient de changer sur l'appareil. */
  schedule(): void {
    if (!this.memory().account) return
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.sync(), DELAY)
    if (this.state === 'synced') this.set('syncing')
  }

  /** La mémoire a changé dans un autre onglet. */
  refresh(): void {
    this.emit()
  }

  async signIn(email: string, password: string): Promise<Result<null>> {
    const response = await this.options.request('POST', '/auth/sign-in/email', { email: email.trim(), password })
    if (response.status === 0 || response.status >= 500) return failure('cloud_error_offline')
    if (response.status === 429) return failure('cloud_error_attempts')
    const user = response.status === 200 ? userOf(response) : null
    if (!user) return failure(SIGN_IN_ERRORS[(response.data as { code?: string } | null)?.code ?? ''] ?? 'cloud_error_unknown')
    this.connect(user)
    return DONE
  }

  /** Version web : la personne s'est peut-être déjà connectée sur le site. On le lui propose, sans rien envoyer. */
  async findSession(): Promise<void> {
    if (this.memory().account) return
    this.suggested = userOf(await this.options.request('GET', '/auth/get-session'))?.email ?? null
    this.emit()
  }

  async useSession(): Promise<Result<null>> {
    const response = await this.options.request('GET', '/auth/get-session')
    const user = userOf(response)
    if (user) this.connect(user)
    else if (response.status !== 200) return failure('cloud_error_offline')
    else {
      this.suggested = null
      this.emit()
    }
    return DONE
  }

  /** Les concours restent sur l'appareil. Ils ne sont simplement plus envoyés. */
  async signOut(): Promise<Result<null>> {
    clearTimeout(this.timer)
    // Dernière chance d'envoyer ce qui ne l'est pas encore.
    await this.sync()
    const response = await this.options.request('POST', '/auth/sign-out', {})
    if (response.status === 0 || response.status >= 500) return failure('cloud_error_offline')
    this.update((memory) => {
      memory.account = null
      memory.shares = {}
    })
    this.suggested = null
    this.emit()
    return DONE
  }

  /** Concours supprimé sur cet appareil par la personne : il le sera aussi dans son compte, si elle y est connectée. */
  forget(id: string): void {
    this.update(({ account, links }) => {
      const link = links[id]
      if (account && (!link || link.user === account.id)) {
        links[id] = { user: account.id, revision: link?.revision ?? 0, updatedAt: '', deleted: true }
      } else delete links[id]
    })
    this.schedule()
  }

  /** Choix entre les deux versions d'un concours changé sur deux appareils. L'autre est supprimée partout. */
  async keep(id: string, copyId: string, version: 'here' | 'other'): Promise<Result<null>> {
    const { contests } = this.options
    const files = new Map((await contests.list()).map((file) => [file.id, file]))
    const [here, other] = [files.get(id), files.get(copyId)]
    if (!here || !other) return DONE
    if (version === 'other') {
      // Le concours garde son numéro et son nom : les autres appareils le retrouvent à sa place.
      const file = { ...other, id, name: here.name, createdAt: here.createdAt, updatedAt: new Date().toISOString() }
      if (!(await contests.replace(file, here.updatedAt))) return failure('cloud_version_changed')
    }
    if (!(await contests.remove(copyId, other.updatedAt))) return failure('cloud_version_changed')
    this.forget(copyId)
    return DONE
  }

  /** Concours liés à un autre compte : à la demande de la personne, celui-ci en reçoit aussi une copie. L'autre garde la sienne. */
  async adopt(): Promise<Result<null>> {
    this.update(({ account, links }) => {
      if (!account) return
      for (const [id, link] of Object.entries(links)) if (link.user !== account.id && !link.deleted) delete links[id]
    })
    await this.sync()
    return DONE
  }

  /** Suivi sur téléphone : l'active ou change l'affichage des noms ; `names` null l'arrête. */
  async share(id: string, names: boolean | null): Promise<Result<null>> {
    // Le concours doit d'abord être en ligne.
    if (names !== null) await this.sync()
    const { account, links } = this.memory()
    if (!account) return failure('follow_sign_in_first')
    if (names !== null && links[id]?.user !== account.id) return failure(links[id] ? 'follow_other_account' : 'cloud_error_offline')
    const path = `/compte/concours/${id}/suivi`
    const response = await (names === null ? this.options.request('DELETE', path) : this.options.request('PUT', path, { noms: names }))
    if (response.status === 401) return failure('cloud_state_signin')
    if (response.status !== 200) return failure(response.status === 404 ? 'follow_unavailable' : 'cloud_error_offline')
    this.update(({ shares }) => {
      if (names === null) delete shares[id]
      else shares[id] = response.data as Share
    })
    this.emit()
    if (names !== null) await this.sync()
    return DONE
  }

  /**
   * Si une synchronisation est en cours, une autre suit : elle a pu passer avant le dernier changement.
   * `quiet` : vérification régulière, qui ne s'affiche pas.
   */
  sync(quiet = false): Promise<void> {
    if (!this.memory().account) return Promise.resolve()
    if (this.running) {
      this.again = true
      return this.running
    }
    const lock = this.options.lock ?? ((task) => task())
    this.running = (async () => {
      if (!quiet) this.set('syncing')
      let result: CloudStatus['state']
      let rounds = 0
      do {
        this.again = false
        result = await lock(() => this.run())
      } while (this.again && result === 'synced' && ++rounds < 5)
      this.set(result)
    })().finally(() => {
      this.running = null
    })
    return this.running
  }

  // -------------------------------------------------------------------------

  private async run(): Promise<CloudStatus['state']> {
    try {
      const { account } = this.memory()
      if (!account) return 'off'
      const { request, contests } = this.options
      // Lue en premier : c'est elle qui prolonge la connexion. Elle dit aussi si quelqu'un d'autre s'est connecté.
      const session = await this.call(() => request('GET', '/auth/get-session'))
      const user = userOf(session)
      if (user?.id !== account.id) return 'signin'
      // Nom ou adresse changés sur le site.
      if (user.name !== account.name || user.email !== account.email) {
        this.update((memory) => {
          if (memory.account?.id === user.id) memory.account = user
        })
      }

      const list = await this.call(() => request('GET', '/compte/concours'))
      const remotes = new Map((list.data as { concours: RemoteEntry[] }).concours.map((entry) => [entry.id, entry]))
      const locals = new Map((await contests.list()).map((file) => [file.id, file]))
      const { links } = this.memory()

      let result: CloudStatus['state'] = 'synced'
      this.elsewhere = 0
      for (const id of new Set([...locals.keys(), ...remotes.keys(), ...Object.keys(links)])) {
        // Se déconnecter arrête tout de suite les envois.
        if (this.memory().account?.id !== account.id) return 'off'
        try {
          await this.syncContest(account.id, id, locals.get(id), remotes.get(id))
        } catch (error) {
          // Ce concours attendra ; les autres continuent.
          if (error instanceof Stop && ['full', 'outdated', 'error'].includes(error.state)) result = error.state
          else throw error
        }
      }
      await this.publish(account.id)
      return result
    } catch (error) {
      if (error instanceof Stop) return error.state
      console.error(error)
      return 'error'
    }
  }

  /** Concours suivis sur téléphone : publie ce qui vient d'être enregistré en ligne. */
  private async publish(user: string): Promise<void> {
    const { request, contests } = this.options
    const list = await request('GET', '/compte/suivis')
    // API pas encore à jour : pas de suivi, et rien d'autre ne change.
    if (list.status === 404) return
    if (list.status !== 200) return void (await this.call(async () => list))
    const { suivis } = list.data as { suivis: Share[] }
    this.update((memory) => {
      if (memory.account?.id === user) memory.shares = Object.fromEntries(suivis.map((share) => [share.concours, share]))
    })
    if (suivis.length === 0) return
    const files = new Map((await contests.list()).map((file) => [file.id, file]))
    for (const share of suivis) {
      const [file, link] = [files.get(share.concours), this.memory().links[share.concours]]
      if (!file || link?.user !== user || link.updatedAt !== file.updatedAt || link.revision <= share.revision) continue
      const view = publicContest(file, share.code, share.noms)
      const response = await request('PUT', `/compte/concours/${file.id}/suivi/vue`, {
        revision: link.revision,
        noms: share.noms,
        vue: view,
        annonces: announcements(view, share.noms)
      })
      // Arrêté ou réglé autrement entre-temps, sur un autre appareil : le prochain passage le verra.
      if (response.status === 404 || response.status === 409) continue
      await this.call(async () => response)
    }
  }

  private async syncContest(user: string, id: string, local: ContestFile | undefined, remote: RemoteEntry | undefined): Promise<void> {
    const { contests } = this.options
    let link: CloudLink | undefined = this.memory().links[id]
    if (link && link.user !== user) {
      if (!remote) {
        if (local) this.elsewhere += 1
        return
      }
      link = undefined
    }

    if (link?.deleted) {
      if (remote && !remote.supprime && remote.revision === link.revision) {
        const response = await this.call(() => this.options.request('DELETE', `/compte/concours/${id}?revision=${link.revision}`))
        if (response.status === 409) return this.repeat()
      }
      // Modifié ailleurs depuis : il revient au prochain passage plutôt que d'être perdu.
      else if (remote && !remote.supprime) this.repeat()
      this.unlink(id)
      return
    }

    const unchanged = link !== undefined && link.updatedAt === local?.updatedAt
    // Une révision plus ancienne que la nôtre (sauvegarde remise sur le serveur) ne prouve rien : on compare.
    const known = link !== undefined && remote !== undefined && link.revision <= remote.revision

    if (!local) {
      if (remote && !remote.supprime) {
        const { file, revision } = await this.download(id)
        if (await contests.replace(file, null)) this.link(user, file, revision)
        else this.repeat()
      } else this.unlink(id)
      return
    }
    if (!remote) return this.upload(user, local, 0)
    if (remote.supprime) {
      if (!known || !unchanged) return this.upload(user, local, remote.revision)
      if (await contests.remove(id, local.updatedAt)) this.unlink(id)
      else this.repeat()
      return
    }
    if (known && link?.revision === remote.revision) {
      if (!unchanged) await this.upload(user, local, remote.revision)
      return
    }

    const { file, revision } = await this.download(id)
    const verdict = known && unchanged ? 'remote' : compareContests(local, file)
    if (verdict === 'same') return this.link(user, local, revision)
    if (verdict === 'remote') {
      if (await contests.replace(file, local.updatedAt)) this.link(user, file, revision)
      else this.repeat()
      return
    }
    if (verdict === 'conflict') {
      // L'écran de la personne ne change pas sous ses yeux : c'est l'autre version qui devient une copie.
      const copy = contestCopy(file, this.options.copySuffix)
      await contests.replace(copy, null)
      // Si l'envoi qui suit échoue, il sera repris sans refaire de copie.
      this.link(user, { ...local, updatedAt: '' }, revision)
      this.copies = [...this.copies, { id, copy: copy.id }]
      this.repeat()
    }
    await this.upload(user, local, revision)
  }

  private async upload(user: string, file: ContestFile, from: number): Promise<void> {
    const response = await this.call(() => this.options.request('PUT', `/compte/concours/${file.id}`, { revision: from, concours: file }))
    if (response.status === 409) return this.repeat()
    this.link(user, file, (response.data as { revision: number }).revision)
  }

  private async download(id: string): Promise<{ file: ContestFile; revision: number }> {
    const response = await this.call(() => this.options.request('GET', `/compte/concours/${id}`))
    const { concours, revision } = response.data as { concours: unknown; revision: number }
    try {
      const file = parseContestFile(JSON.stringify(concours))
      if (file.id === id) return { file, revision }
    } catch {
      // Enregistré par une version plus récente de Concors : on n'y touche pas.
    }
    throw new Stop('outdated')
  }

  /** Ne renvoie que les réponses utiles : 200, ou 409 (le concours a changé ailleurs entre-temps). */
  private async call(send: () => Promise<CloudResponse>): Promise<CloudResponse> {
    const response = await send()
    if ((response.status === 200 && response.data !== undefined) || response.status === 409) return response
    if (response.status === 0 || response.status === 429 || response.status >= 500) throw new Stop('offline')
    if (response.status === 401) throw new Stop('signin')
    if (response.status === 413) throw new Stop('full')
    throw new Stop('error')
  }

  private repeat(): void {
    this.again = true
  }

  private memory(): CloudMemory {
    return readMemory(this.options.storage)
  }

  private update(change: (memory: CloudMemory) => void): void {
    const memory = this.memory()
    change(memory)
    this.options.storage.write(JSON.stringify(memory))
  }

  private link(user: string, file: ContestFile, revision: number): void {
    this.update(({ links }) => {
      // Supprimé pendant l'envoi : la suppression reste à faire.
      const deleted = links[file.id]?.deleted
      links[file.id] = { user, revision, updatedAt: file.updatedAt, ...(deleted && { deleted }) }
      if (deleted) this.repeat()
    })
  }

  private unlink(id: string): void {
    if (this.memory().links[id]) this.update(({ links }) => delete links[id])
  }

  private connect(account: CloudUser): void {
    this.update((memory) => {
      if (memory.account?.id !== account.id) memory.shares = {}
      memory.account = account
    })
    this.suggested = null
    void this.sync()
  }

  private set(state: CloudStatus['state']): void {
    this.state = state
    this.emit()
  }

  private emit(): void {
    this.options.onStatus(this.status)
  }
}
