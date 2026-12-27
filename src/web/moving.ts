import { t } from '@shared/i18n'
import type { ContestFile } from '@engine/index'
import { compareContests, contestCopy } from '@shared/cloud'
import { parseContestFile } from '@shared/contestFile'
import { BrowserContestStore } from './storage'

/**
 * Les anciennes adresses transfèrent les concours du navigateur par étapes jusqu'à marca.pedtanca.fr.
 *
 * Le navigateur range les concours par adresse : une simple redirection les ferait disparaître. L'ancienne
 * adresse ouvre donc d'abord la nouvelle dans un cadre invisible, lui remet les concours et les réglages,
 * attend sa confirmation, puis y mène. Sans internet ou en cas d'échec, le logiciel s'ouvre comme avant.
 * Les concours restent aussi à l'ancienne adresse : rien n'y est effacé.
 */
const ORIGINS = new Map([
  ['https://www.pedtanca.fr', 'https://concors.pedtanca.fr'],
  ['https://concors.pedtanca.fr', 'https://marca.pedtanca.fr']
])
const RECEPTION = '#/reception'
const MOVED_KEY = 'pedtanca:moved'
/** Choix déjà faits, à ne pas redemander. */
const PREFERENCES = ['analytics', 'analytics-terms', 'analytics-id', 'welcome-seen', 'sidebar'].map((key) => `pedtanca:${key}`)

type Message =
  | { type: 'ready' }
  | { type: 'contests'; contests: ContestFile[]; preferences: Record<string, string> }
  /** `offline` : la nouvelle adresse sait maintenant s'ouvrir sans internet. */
  | { type: 'received'; offline: boolean }
  | { type: 'failed' }

/** Ce qui a déjà été remis : la date de chaque concours à ce moment. */
interface Moved {
  offline: boolean
  contests: Record<string, string>
}

function readMoved(): Moved | null {
  try {
    return JSON.parse(localStorage.getItem(MOVED_KEY) ?? 'null') as Moved | null
  } catch {
    return null
  }
}

function nextMessage(origin: string, source: () => unknown, timeout: number): Promise<Message> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      window.removeEventListener('message', listener)
      reject(new Error('Pas de réponse de la nouvelle adresse'))
    }, timeout)
    const listener = (event: MessageEvent<Message>) => {
      if (event.origin !== origin || event.source !== source()) return
      clearTimeout(timer)
      window.removeEventListener('message', listener)
      resolve(event.data)
    }
    window.addEventListener('message', listener)
  })
}

/** Ancienne adresse. Vrai si la page est en train de mener à la nouvelle. */
export async function moveToNewAddress(): Promise<boolean> {
  // Les écrans publics et les aperçus déjà ouverts restent où sont leurs concours.
  const destination = ORIGINS.get(window.location.origin)
  if (!destination || /^#\/(public|print)\//.test(window.location.hash)) return false
  const leave = () => {
    window.location.replace(`${destination}/app/${window.location.search}`)
    return true
  }

  const frame = document.createElement('iframe')
  const root = document.getElementById('root')
  try {
    const { contests } = await new BrowserContestStore().list()
    const moved = readMoved()
    const pending = contests.filter((contest) => moved?.contests[contest.id] !== contest.updatedAt)
    if (moved && pending.length === 0 && (moved.offline || navigator.onLine)) return leave()
    if (!navigator.onLine) return false

    if (root) root.textContent = t('moving')
    frame.hidden = true
    frame.src = `${destination}/app/${RECEPTION}`
    const answer = (timeout: number) => nextMessage(destination, () => frame.contentWindow, timeout)
    const ready = answer(15_000)
    document.body.append(frame)
    if ((await ready).type !== 'ready') throw new Error('Réponse inattendue')

    const preferences: Record<string, string> = {}
    for (const key of PREFERENCES) {
      const value = localStorage.getItem(key)
      if (value !== null) preferences[key] = value
    }
    const received = answer(60_000)
    frame.contentWindow?.postMessage({ type: 'contests', contests: pending, preferences } satisfies Message, destination)
    const result = await received
    if (result.type !== 'received') throw new Error('Transfert refusé')
    const dates = Object.fromEntries(contests.map((contest) => [contest.id, contest.updatedAt]))
    localStorage.setItem(MOVED_KEY, JSON.stringify({ offline: result.offline, contests: dates } satisfies Moved))
    return leave()
  } catch (error) {
    console.error(error)
    if (root) root.textContent = ''
    return false
  } finally {
    frame.remove()
  }
}

async function receive(contests: ContestFile[], preferences: Record<string, string>): Promise<void> {
  const store = new BrowserContestStore()
  const known = new Map((await store.list()).contests.map((contest) => [contest.id, contest]))
  for (const received of contests) {
    const file = parseContestFile(JSON.stringify(received))
    const local = known.get(file.id)
    const verdict = local ? compareContests(local, file) : 'new'
    let done = true
    if (verdict === 'new') done = await store.replace(file, null)
    else if (verdict === 'remote') done = await store.replace(file, local!.updatedAt)
    else if (verdict === 'conflict') done = await store.replace(contestCopy(file, t('moving_copy_suffix')), null)
    if (!done) throw new Error('Concours modifié pendant le transfert')
  }
  for (const key of PREFERENCES) {
    const value = preferences[key]
    if (typeof value === 'string' && localStorage.getItem(key) === null) localStorage.setItem(key, value)
  }
}

/** Garde le logiciel sur l'appareil dès maintenant : il doit s'ouvrir sans internet à la nouvelle adresse aussi. */
async function keepOffline(): Promise<boolean> {
  if (!('serviceWorker' in navigator)) return false
  try {
    await navigator.serviceWorker.register('./sw.js', { scope: './' })
    return await Promise.race([
      navigator.serviceWorker.ready.then(() => true),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 15_000))
    ])
  } catch {
    return false
  }
}

/** Nouvelle adresse, ouverte par l'ancienne dans un cadre invisible. Vrai si c'est le cas : rien à afficher. */
export function receiveFromOldAddress(): boolean {
  if (window.location.hash !== RECEPTION || window.parent === window) return false
  const source = [...ORIGINS].find(([, destination]) => destination === window.location.origin)?.[0]
  if (!source) return true
  const answer = (message: Message) => window.parent.postMessage(message, source)
  void (async () => {
    try {
      const message = nextMessage(source, () => window.parent, 60_000)
      answer({ type: 'ready' })
      const data = await message
      if (data.type !== 'contests') throw new Error('Message inattendu')
      await receive(data.contests, data.preferences)
      answer({ type: 'received', offline: await keepOffline() })
    } catch (error) {
      console.error(error)
      answer({ type: 'failed' })
    }
  })()
  return true
}
