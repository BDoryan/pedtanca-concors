import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createContestFile, dispatch, replay, undo, type ContestAction, type ContestFile } from '../../src/engine'
import { ContestStore } from '../../src/main/store'
import type { CloudStatus } from '../../src/shared/api'
import { Cloud, cloudRequest, compareContests, readMemory } from '../../src/shared/cloud'
import { FakeCloudApi } from '../cloud-api'

const configuration = {
  discipline: 'PETANQUE',
  course: 'FRAMING_NO_LIMIT',
  composition: 'SELECTION',
  formation: 'ONE_ON_ONE'
} as const
const PASSWORD = 'une-boule-pres-du-but'

let api: FakeCloudApi
let clock = 0
const now = () => new Date(Date.UTC(2026, 11, 27) + ++clock * 1000)

/** Un appareil : ses concours en mémoire, et le vrai moteur de synchronisation. */
function device() {
  const contests = new Map<string, ContestFile>()
  let memory: string | null = null
  const states: CloudStatus['state'][] = []
  const cloud = new Cloud({
    request: async (method, path, body) => api.handle(method, path, structuredClone(body)),
    storage: { read: () => memory, write: (content) => void (memory = content) },
    contests: {
      list: async () => [...contests.values()],
      replace: async (file, expected) => {
        if ((contests.get(file.id)?.updatedAt ?? null) !== expected) return false
        contests.set(file.id, file)
        return true
      },
      remove: async (id, expected) => contests.get(id)?.updatedAt === expected && contests.delete(id)
    },
    copySuffix: '(autre appareil)',
    onStatus: (status) => states.push(status.state)
  })
  return {
    cloud,
    contests,
    states,
    links: () => readMemory({ read: () => memory, write: () => undefined }).links,
    create(name: string): string {
      const id = crypto.randomUUID()
      contests.set(id, createContestFile({ id, name, configuration, now: now() }))
      return id
    },
    act(id: string, action: ContestAction) {
      contests.set(id, dispatch(contests.get(id)!, action, now()))
    },
    undo(id: string) {
      contests.set(id, undo(contests.get(id)!, now()))
    },
    /** Suppression par la personne. */
    delete(id: string) {
      contests.delete(id)
      cloud.forget(id)
    },
    teams: (id: string) => replay(contests.get(id)!).teams.map((team) => team.players[0]),
    names: () => [...contests.values()].map((contest) => contest.name).sort(),
    async signIn(email = 'club@exemple.fr') {
      expect(await cloud.signIn(email, PASSWORD)).toEqual({ ok: true, value: null })
      await cloud.sync()
    }
  }
}
type Device = ReturnType<typeof device>
const add = (name: string): ContestAction => ({ type: 'addTeam', players: [name] })

beforeEach(() => {
  api = new FakeCloudApi()
})

/** Deux appareils du même compte, avec le même concours. */
async function pair(): Promise<{ a: Device; b: Device; id: string }> {
  const [a, b] = [device(), device()]
  const id = a.create('Concours du club')
  a.act(id, add('Anna'))
  await a.signIn()
  await b.signIn()
  expect(b.contests.get(id)).toEqual(a.contests.get(id))
  return { a, b, id }
}

describe('Copie en ligne des concours', () => {
  it('sans compte, n’envoie rien', async () => {
    const a = device()
    const id = a.create('Concours du club')
    await a.cloud.sync()
    a.delete(id)
    a.cloud.schedule()
    expect(api.calls).toEqual([])
    expect(a.cloud.status).toMatchObject({ email: null, state: 'off' })
  })

  it('refuse un mauvais mot de passe avec un message clair', async () => {
    const a = device()
    expect(await a.cloud.signIn('club@exemple.fr', 'non')).toEqual({ ok: false, error: { key: 'cloud_error_password', params: {} } })
    api.down = () => true
    expect(await a.cloud.signIn('club@exemple.fr', PASSWORD)).toEqual({ ok: false, error: { key: 'cloud_error_offline', params: {} } })
    expect(a.cloud.status.email).toBeNull()
  })

  it('envoie les concours, puis seulement ce qui change', async () => {
    const { a, b, id } = await pair()
    expect(a.cloud.status).toMatchObject({ email: 'club@exemple.fr', state: 'synced' })
    api.calls.length = 0
    await a.cloud.sync()
    expect(api.calls).toEqual(['GET /auth/get-session', 'GET /compte/concours', 'GET /compte/suivis'])

    a.act(id, add('Bruno'))
    await a.cloud.sync()
    await b.cloud.sync()
    expect(b.teams(id)).toEqual(['Anna', 'Bruno'])
    a.undo(id)
    await a.cloud.sync()
    await b.cloud.sync()
    expect(b.teams(id)).toEqual(['Anna'])
  })

  it('continue sans internet, et envoie tout au retour', async () => {
    const { a, b, id } = await pair()
    api.down = () => true
    a.act(id, add('Bruno'))
    await a.cloud.sync()
    expect(a.cloud.status.state).toBe('offline')
    a.act(id, add('Chloé'))
    api.down = () => false
    await a.cloud.sync()
    await b.cloud.sync()
    expect(a.cloud.status.state).toBe('synced')
    expect(b.teams(id)).toEqual(['Anna', 'Bruno', 'Chloé'])
  })

  it('modifié des deux côtés : garde les deux versions, une seule fois', async () => {
    const { a, b, id } = await pair()
    a.act(id, add('Bruno'))
    await a.cloud.sync()
    b.act(id, add('Chloé'))
    // La connexion coupe juste après la copie : la reprise n'en refait pas une autre.
    api.down = (call) => call.startsWith('PUT')
    await b.cloud.sync()
    expect(b.cloud.status.state).toBe('offline')
    api.down = () => false
    await b.cloud.sync()
    // L'écran de la personne n'a pas changé ; l'autre version est à côté.
    expect(b.teams(id)).toEqual(['Anna', 'Chloé'])
    const [copy] = b.cloud.status.copies
    expect(b.cloud.status.copies).toEqual([{ id, copy: expect.any(String) }])
    expect(b.contests.get(copy!.copy)?.name).toBe('Concours du club (autre appareil)')
    await a.cloud.sync()
    for (const { names, contests } of [a, b]) {
      expect(names()).toEqual(['Concours du club', 'Concours du club (autre appareil)'])
      expect([...contests.values()].map((contest) => contest.actions.length)).toEqual([2, 2])
    }
    expect(a.cloud.status.copies).toEqual([])
    expect([...a.contests.values()].map((c) => c.id).sort()).toEqual([...b.contests.values()].map((c) => c.id).sort())
  })

  /** Le même concours, changé sur deux appareils : « b » vient de découvrir la double version. */
  async function diverged() {
    const { a, b, id } = await pair()
    a.act(id, add('Bruno'))
    await a.cloud.sync()
    b.act(id, add('Chloé'))
    await b.cloud.sync()
    return { a, b, id, copy: b.cloud.status.copies[0]!.copy }
  }

  it.each([
    ['here', ['Anna', 'Chloé']],
    ['other', ['Anna', 'Bruno']]
  ] as const)('deux versions, garder « %s » : une seule reste, sur tous les appareils', async (version, teams) => {
    const { a, b, id, copy } = await diverged()
    await a.cloud.sync()
    expect(a.names()).toHaveLength(2)
    expect(await b.cloud.keep(id, copy, version)).toEqual({ ok: true, value: null })
    await b.cloud.sync()
    await a.cloud.sync()
    for (const side of [a, b]) {
      expect(side.names()).toEqual(['Concours du club'])
      expect(side.teams(id)).toEqual(teams)
    }
    expect(api.stored()).toHaveLength(1)
  })

  it('choisir sans internet : le choix part au retour ; rien à choisir si une version a déjà disparu', async () => {
    const { b, id, copy } = await diverged()
    api.down = () => true
    await b.cloud.keep(id, copy, 'other')
    await b.cloud.sync()
    expect(b.teams(id)).toEqual(['Anna', 'Bruno'])
    api.down = () => false
    await b.cloud.sync()
    expect(api.stored()).toHaveLength(1)
    expect(await b.cloud.keep(id, copy, 'here')).toEqual({ ok: true, value: null })
    expect(b.teams(id)).toEqual(['Anna', 'Bruno'])
  })

  it('dit pour chaque concours s’il est enregistré en ligne', async () => {
    const { a, id } = await pair()
    const saved = (contest: string) => a.cloud.status.saved[contest] === a.contests.get(contest)?.updatedAt
    expect(saved(id)).toBe(true)
    api.down = () => true
    a.act(id, add('Bruno'))
    const second = a.create('Créé sans internet')
    await a.cloud.sync()
    expect([saved(id), saved(second)]).toEqual([false, false])
    api.down = () => false
    await a.cloud.sync()
    expect([saved(id), saved(second)]).toEqual([true, true])
    // Lié à un autre compte : il reste sur l'appareil.
    await a.cloud.signOut()
    expect(a.cloud.status.saved).toEqual({})
    await a.signIn('autre@exemple.fr')
    expect(a.cloud.status.saved[id]).toBeNull()
  })

  it('réponse perdue après un envoi réussi : pas de fausse double version', async () => {
    const { a, id } = await pair()
    a.act(id, add('Bruno'))
    const handle = api.handle.bind(api)
    api.handle = (method, path, body) => {
      const response = handle(method, path, body)
      return method === 'PUT' ? { status: 0, data: null } : response
    }
    await a.cloud.sync()
    api.handle = handle
    a.act(id, add('Chloé'))
    await a.cloud.sync()
    expect(a.names()).toEqual(['Concours du club'])
    expect(api.stored()[0]!.actions).toHaveLength(3)
  })

  it('supprimé sur un appareil : supprimé partout, sauf si l’autre l’a modifié', async () => {
    const { a, b, id } = await pair()
    const kept = a.create('Modifié ailleurs')
    await a.cloud.sync()
    await b.cloud.sync()
    a.delete(id)
    a.delete(kept)
    await a.cloud.sync()
    expect(api.stored()).toEqual([])
    b.act(kept, add('Bruno'))
    await b.cloud.sync()
    expect(b.names()).toEqual(['Modifié ailleurs'])
    await a.cloud.sync()
    expect(a.teams(kept)).toEqual(['Bruno'])
  })

  it('supprimé sans internet, ou pendant un envoi : la suppression suit', async () => {
    const { a, id } = await pair()
    api.down = () => true
    a.delete(id)
    await a.cloud.sync()
    api.down = () => false
    await a.cloud.sync()
    expect(api.stored()).toEqual([])

    const second = a.create('Vite supprimé')
    const handle = api.handle.bind(api)
    api.handle = (method, path, body) => {
      if (method === 'PUT') a.delete(second)
      return handle(method, path, body)
    }
    await a.cloud.sync()
    api.handle = handle
    await a.cloud.sync()
    expect(a.names()).toEqual([])
    expect(api.stored()).toEqual([])
    expect(a.links()).toEqual({})
  })

  it('une perte n’est jamais prise pour une suppression, d’un côté comme de l’autre', async () => {
    const { a, id } = await pair()
    // Navigateur vidé ou fichier abîmé : le concours revient du compte.
    a.contests.clear()
    await a.cloud.sync()
    expect(a.teams(id)).toEqual(['Anna'])
    // Base en ligne vidée : le concours y est renvoyé.
    api.contests.clear()
    await a.cloud.sync()
    expect(a.teams(id)).toEqual(['Anna'])
    expect(api.stored()).toHaveLength(1)
  })

  it('une ancienne sauvegarde remise sur le serveur ne fait pas reculer l’appareil', async () => {
    const { a, id } = await pair()
    const old = structuredClone([...api.contests])
    for (const name of ['Bruno', 'Chloé']) {
      a.act(id, add(name))
      await a.cloud.sync()
    }
    api.contests.clear()
    for (const [key, entry] of old) api.contests.set(key, entry)
    await a.cloud.sync()
    expect(a.teams(id)).toEqual(['Anna', 'Bruno', 'Chloé'])
    expect(api.stored()[0]!.actions).toHaveLength(3)
  })

  it('déconnexion : tout reste sur l’appareil, et rien ne part dans le compte de quelqu’un d’autre', async () => {
    const { a, id } = await pair()
    expect(await a.cloud.signOut()).toEqual({ ok: true, value: null })
    expect(a.names()).toEqual(['Concours du club'])
    api.calls.length = 0
    await a.cloud.sync()
    expect(api.calls).toEqual([])

    await a.signIn('autre@exemple.fr')
    expect(api.stored()).toEqual([])
    expect(a.cloud.status).toMatchObject({ state: 'synced', elsewhere: 1 })
    a.create('À moi')
    await a.cloud.sync()
    expect(api.stored().map((contest) => contest.name)).toEqual(['À moi'])

    // Supprimer ici un concours lié à un autre compte ne le supprime pas là-bas.
    a.delete(id)
    await a.cloud.sync()
    api.session = 'club@exemple.fr'
    expect(api.stored()).toHaveLength(1)
  })

  it('connexion expirée, ou autre personne connectée sur le site : arrêt et demande de reconnexion', async () => {
    const { a, id } = await pair()
    for (const [session, player] of [[null, 'Bruno'], ['autre@exemple.fr', 'Chloé']] as const) {
      api.session = session
      a.act(id, add(player))
      await a.cloud.sync()
      expect(a.cloud.status).toMatchObject({ email: 'club@exemple.fr', state: 'signin' })
    }
    expect(api.stored()).toEqual([])
    await a.signIn()
    expect(a.cloud.status.state).toBe('synced')
  })

  it('déjà connecté sur le site : le propose, sans rien envoyer avant l’accord', async () => {
    const a = device()
    a.create('Concours du club')
    api.session = 'club@exemple.fr'
    await a.cloud.findSession()
    expect(a.cloud.status).toMatchObject({ email: null, suggested: 'club@exemple.fr', state: 'off' })
    await a.cloud.sync()
    expect(api.stored()).toEqual([])
    await a.cloud.useSession()
    await a.cloud.sync()
    expect(api.stored()).toHaveLength(1)
  })

  it('un concours illisible ou refusé n’empêche pas les autres', async () => {
    const { a, b, id } = await pair()
    const [key, entry] = [...api.contests][0]!
    api.contests.set(key, { revision: entry.revision + 1, contest: { ...entry.contest!, version: 99 as 2 } })
    b.create('Autre concours')
    await b.cloud.sync()
    expect(b.cloud.status.state).toBe('outdated')
    expect(b.teams(id)).toEqual(['Anna'])
    expect(api.stored().map((contest) => contest.name).sort()).toEqual(['Autre concours', 'Concours du club'])

    const handle = api.handle.bind(api)
    api.handle = (method, path, body) => (method === 'PUT' ? { status: 413, data: null } : handle(method, path, body))
    a.create('En trop')
    api.contests.delete(key)
    await a.cloud.sync()
    expect(a.cloud.status.state).toBe('full')
  })

  it('compare deux versions', () => {
    const base = dispatch(createContestFile({ id: 'c', name: 'C', configuration, now: now() }), add('Anna'), now())
    const [one, two] = [dispatch(base, add('Bruno'), now()), dispatch(base, add('Chloé'), now())]
    expect(compareContests(base, structuredClone(base))).toBe('same')
    expect(compareContests(one, base)).toBe('local')
    expect(compareContests(base, one)).toBe('remote')
    expect(compareContests(one, two)).toBe('conflict')
  })

  it('compresse les envois et traduit une panne en « pas de réponse »', async () => {
    let sent: RequestInit = {}
    const request = cloudRequest('https://api.test', async (_url, init) => {
      sent = init
      return new Response('{"revision":1}')
    })
    expect(await request('PUT', '/compte/concours/c', { revision: 0 })).toEqual({ status: 200, data: { revision: 1 } })
    expect(sent.headers).toMatchObject({ 'Content-Encoding': 'gzip' })
    expect(FakeCloudApi.body(Buffer.from(sent.body as ArrayBuffer), 'gzip')).toEqual({ revision: 0 })
    const broken = cloudRequest('https://api.test', async () => Promise.reject(new TypeError('Failed to fetch')))
    expect(await broken('GET', '/')).toEqual({ status: 0, data: null })
  })
})

describe('ContestStore : versions reçues du compte', () => {
  let directory: string
  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'pm-cloud-'))
  })
  afterEach(() => rm(directory, { recursive: true, force: true }))

  it('ne remplace ni ne supprime un concours modifié entre-temps, et met de côté un fichier illisible', async () => {
    const id = crypto.randomUUID()
    await writeFile(join(directory, `${id}.json`), '{ abîmé')
    const store = new ContestStore(directory)
    expect(await store.load()).toHaveLength(1)
    const file = createContestFile({ id, name: 'Concours du club', configuration, now: now() })
    expect(await store.replace(file, null)).toBe(true)
    expect((await readdir(directory)).sort()).toEqual([`${id}.json`, `${id}.json.illisible`])

    const changed = await store.dispatch(id, add('Anna'))
    expect(await store.replace(file, file.updatedAt)).toBe(false)
    expect(await store.replace(file, null)).toBe(false)
    expect(await store.remove(id, file.updatedAt)).toBe(false)
    expect(store.get(id)).toEqual(changed)
    expect(await store.remove(id, changed.updatedAt)).toBe(true)
    expect(store.list()).toEqual([])
  })

  it('autre compte : les concours restent liés au premier, et la personne peut les ajouter au second', async () => {
    const { a, b, id } = await pair()
    await a.cloud.signOut()
    await a.signIn('autre@exemple.fr')
    expect(api.stored()).toEqual([])
    await a.cloud.adopt()
    expect(a.cloud.status).toMatchObject({ elsewhere: 0, saved: { [id]: a.contests.get(id)!.updatedAt } })
    expect(api.stored()).toHaveLength(1)
    a.act(id, add('Bruno'))
    await a.cloud.sync()

    // Le premier compte garde sa copie, sans le changement fait dans l'autre.
    api.session = 'club@exemple.fr'
    expect(api.stored()[0]!.actions).toHaveLength(1)
    await b.cloud.sync()
    expect(b.teams(id)).toEqual(['Anna'])
  })

  it('suivi sur téléphone : activé sur demande, publié à chaque changement, arrêté', async () => {
    const a = device()
    const id = a.create('Concours du club')
    a.act(id, add('Anna'))
    expect(await a.cloud.share(id, false)).toMatchObject({ ok: false, error: { key: 'follow_sign_in_first' } })
    await a.signIn()
    const follow = () => [...api.follows.values()][0]
    expect(follow()).toBeUndefined()

    expect(await a.cloud.share(id, false)).toEqual({ ok: true, value: null })
    const { code } = a.cloud.status.shares[id]!
    expect(follow()).toMatchObject({ code, noms: false, revision: 1 })
    expect(JSON.stringify(follow()!.vue)).not.toContain('Anna')

    a.act(id, add('Bruno'))
    await a.cloud.sync()
    expect(replay(follow()!.vue!).teams).toHaveLength(2)
    const calls = api.calls.length
    await a.cloud.sync(true)
    expect(api.calls.slice(calls)).toEqual(['GET /auth/get-session', 'GET /compte/concours', 'GET /compte/suivis'])

    // Même lien avec les noms.
    await a.cloud.share(id, true)
    expect(a.cloud.status.shares[id]).toEqual({ code, names: true })
    expect(JSON.stringify(follow()!.vue)).toContain('Bruno')

    // Un second appareil du même compte publie aussi ses changements.
    const b = device()
    await b.signIn()
    b.act(id, add('Chloé'))
    await b.cloud.sync()
    expect(replay(follow()!.vue!).teams).toHaveLength(3)

    await a.cloud.share(id, null)
    expect(a.cloud.status.shares).toEqual({})
    expect(follow()).toBeUndefined()
    await b.cloud.sync()
    expect(b.cloud.status).toMatchObject({ shares: {}, state: 'synced' })
  })

  it('API sans le suivi : la synchronisation marche comme avant', async () => {
    const { a, id } = await pair()
    const handle = api.handle.bind(api)
    api.handle = (method, path, body) => (path.includes('suivi') ? { status: 404, data: null } : handle(method, path, body))
    a.act(id, add('Bruno'))
    await a.cloud.sync()
    expect(a.cloud.status.state).toBe('synced')
    expect(await a.cloud.share(id, false)).toMatchObject({ ok: false, error: { key: 'follow_unavailable' } })
  })
})
