import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  net,
  shell,
  type IpcMainInvokeEvent,
  type WebContents
} from 'electron'
import { z } from 'zod'
import { ContestError, type ContestFile } from '../engine/types'
import { IPC, type PrintKind, type PublicKind, type Result } from '../shared/api'
import { bugReportUrl } from '../shared/bugReport'
import { API_URL, Cloud, cloudRequest } from '../shared/cloud'
import { LINKS, type LinkTarget } from '../shared/links'
import { t } from '../shared/i18n'
import { contestActionSchema } from '../shared/schema'
import { COMPOSITIONS, COURSES, DISCIPLINES, FORMATIONS, MINUTES_RANGE, POINTS_RANGE } from '../engine/configuration'
import { ContestStore } from './store'
import { Updater } from './updater'

// Le nom affiché change, mais les concours et les préférences restent dans le profil historique.
const userData = process.env.PM_USER_DATA ?? join(app.getPath('appData'), 'PetanqueManager')
mkdirSync(userData, { recursive: true })
app.setPath('userData', userData)
app.setPath('sessionData', userData)

const store = new ContestStore(join(app.getPath('userData'), 'contests'))
let loadErrors: { fileName: string }[] = []
let mainWindow: BrowserWindow | null = null
const updater = new Updater((status) => broadcast(IPC.updateChanged, status))
const publicWindows = new Map<string, BrowserWindow>()

// Copie en ligne pour qui se connecte. La connexion elle-même est un cookie du profil de l'application :
// les fenêtres ne voient ni ce cookie ni l'API, elles passent par les messages ci-dessous.
const SYSTEMS: Partial<Record<NodeJS.Platform, string>> = { win32: 'Windows', darwin: 'Macintosh' }
const cloudFile = join(userData, 'compte.json')
/** API locale, pour travailler sur le compte (voir pedtanca-api) : jamais dans l'application installée. */
const localApi = app.isPackaged ? undefined : process.env.PM_API_URL
const cloud = new Cloud({
  request: cloudRequest(localApi || API_URL, (url, init) => net.fetch(url, init), {
    // L'API n'accepte que les adresses connues : celle du site. L'appareil apparaît sous « Concors, Windows » dans « Mon compte ».
    Origin: localApi ? 'http://127.0.0.1:4321' : 'https://www.pedtanca.fr',
    'User-Agent': `Concors/${app.getVersion()} (${SYSTEMS[process.platform] ?? 'Linux'})`
  }),
  storage: {
    read: () => {
      try {
        return readFileSync(cloudFile, 'utf8')
      } catch {
        return null
      }
    },
    write: (content) => {
      writeFileSync(`${cloudFile}.tmp`, content, { encoding: 'utf8', mode: 0o600 })
      renameSync(`${cloudFile}.tmp`, cloudFile)
    }
  },
  contests: {
    list: async () => store.list(),
    replace: async (file, expected) => {
      const done = await store.replace(file, expected)
      if (done) broadcast(IPC.contestChanged, file)
      return done
    },
    remove: async (id, expected) => {
      const done = await store.remove(id, expected)
      if (done) contestDeleted(id)
      return done
    }
  },
  copySuffix: t('cloud_copy_suffix'),
  onStatus: (status) => broadcast(IPC.cloudChanged, status)
})

const contestId = z.string().regex(/^[a-zA-Z0-9-]{1,64}$/)
const configurationSchema = z.object({
  discipline: z.enum(DISCIPLINES),
  course: z.enum(COURSES),
  composition: z.enum(COMPOSITIONS),
  formation: z.enum(FORMATIONS),
  consolation: z.boolean().optional(),
  points: z.number().int().min(POINTS_RANGE.min).max(POINTS_RANGE.max).optional(),
  minutes: z.number().int().min(MINUTES_RANGE.min).max(MINUTES_RANGE.max).optional()
})
const printKind = z.enum(['confrontations', 'confrontations-players', 'ranking-teams', 'ranking-players', 'follow'])
const publicKind = z.enum(['parties', 'parties-players', 'ranking', 'ranking-players'])
const reportContext = z.object({ screen: z.string().max(40), contest: z.string().max(200).optional() })
const linkTarget = z.enum(Object.keys(LINKS) as [LinkTarget, ...LinkTarget[]])

// ---------------------------------------------------------------------------
// Fenêtres
// ---------------------------------------------------------------------------

function createWindow(route: string, options: Electron.BrowserWindowConstructorOptions = {}): BrowserWindow {
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 640,
    show: false,
    backgroundColor: '#FFFFFF',
    title: t('app_title', { version: app.getVersion() }),
    icon: join(app.getAppPath(), 'resources', 'icon.png'),
    ...options,
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false
    }
  })

  // Le titre reste celui de l'application, quel que soit le <title> de la page.
  window.on('page-title-updated', (event) => event.preventDefault())
  // Aucune navigation ni ouverture de fenêtre depuis le contenu.
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event, url) => {
    if (url !== window.webContents.getURL()) event.preventDefault()
  })

  const devServer = process.env.ELECTRON_RENDERER_URL
  if (!app.isPackaged && devServer) {
    void window.loadURL(`${devServer}#${route}`)
  } else {
    void window.loadFile(join(import.meta.dirname, '../renderer/index.html'), { hash: route })
  }
  return window
}

function createMainWindow(): void {
  mainWindow = createWindow('/')
  mainWindow.once('ready-to-show', () => {
    mainWindow?.maximize()
    mainWindow?.show()
  })
  mainWindow.on('closed', () => {
    mainWindow = null
    // Les écrans publics et les aperçus n'ont pas de sens sans la fenêtre principale.
    for (const window of BrowserWindow.getAllWindows()) window.close()
  })
}

/** Écran public (parties lancées ou classement), F11 pour le plein écran. */
function openPublicWindow(id: string, kind: PublicKind): void {
  const key = `${kind}:${id}`
  const existing = publicWindows.get(key)
  if (existing && !existing.isDestroyed()) {
    existing.focus()
    return
  }
  const window = createWindow(`/public/${kind}/${id}`)
  publicWindows.set(key, window)
  window.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      window.setFullScreen(!window.isFullScreen())
      event.preventDefault()
    }
  })
  window.once('ready-to-show', () => {
    window.maximize()
    window.show()
  })
  window.on('closed', () => publicWindows.delete(key))
}

function openPrintPreview(id: string, kind: PrintKind): void {
  const window = createWindow(`/print/${kind}/${id}`, { width: 960, height: 1000, minWidth: 700 })
  window.setMenuBarVisibility(false)
  window.once('ready-to-show', () => window.show())
}

function broadcast(channel: string, payload: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(channel, payload)
  }
}

/** Concours modifié par la personne : toutes les fenêtres suivent, et le compte s'il y en a un. */
function contestChanged(file: ContestFile): ContestFile {
  broadcast(IPC.contestChanged, file)
  cloud.schedule()
  return file
}

function contestDeleted(id: string): void {
  for (const [key, window] of publicWindows) if (key.endsWith(`:${id}`)) window.close()
  broadcast(IPC.contestDeleted, id)
}

function windowOf(sender: WebContents): BrowserWindow | undefined {
  return BrowserWindow.fromWebContents(sender) ?? undefined
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------

async function attempt<T>(task: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, value: await task() }
  } catch (error) {
    if (error instanceof ContestError) return { ok: false, error: { key: error.key, params: error.params } }
    console.error(error)
    const message = error instanceof Error ? error.message : String(error)
    return { ok: false, error: { key: 'unexpected_error', params: { message } } }
  }
}

function handle(channel: string, listener: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown): void {
  ipcMain.handle(channel, listener)
}

function registerIpc(): void {
  handle(IPC.listContests, () => ({ contests: store.list(), loadErrors }))

  handle(IPC.createContest, (_event, name, configuration) =>
    attempt(async () => {
      return contestChanged(await store.create(z.string().max(200).parse(name), configurationSchema.parse(configuration)))
    })
  )

  handle(IPC.dispatch, (_event, id, action) =>
    attempt(async () => {
      return contestChanged(await store.dispatch(contestId.parse(id), contestActionSchema.parse(action)))
    })
  )

  handle(IPC.undo, (_event, id) =>
    attempt(async () => {
      return contestChanged(await store.undo(contestId.parse(id)))
    })
  )

  handle(IPC.redo, (_event, id) =>
    attempt(async () => {
      return contestChanged(await store.redo(contestId.parse(id)))
    })
  )

  handle(IPC.deleteContest, (_event, id) =>
    attempt(async () => {
      const valid = contestId.parse(id)
      await store.delete(valid)
      cloud.forget(valid)
      contestDeleted(valid)
      return null
    })
  )

  handle(IPC.openPublicWindow, (_event, id, kind) => {
    openPublicWindow(contestId.parse(id), publicKind.parse(kind))
  })

  handle(IPC.openPrintPreview, (_event, id, kind) => {
    openPrintPreview(contestId.parse(id), printKind.parse(kind))
  })

  handle(
    IPC.print,
    (event) =>
      new Promise<void>((resolve) => {
        event.sender.print({ printBackground: true }, () => resolve())
      })
  )

  handle(IPC.printToPdf, (event, defaultName) =>
    attempt(async () => {
      const name = safeFileName(z.string().max(200).parse(defaultName))
      const pdf = await event.sender.printToPDF({ printBackground: true, preferCSSPageSize: true })
      const owner = windowOf(event.sender)
      const options: Electron.SaveDialogOptions = {
        defaultPath: join(app.getPath('documents'), `${name}.pdf`),
        filters: [{ name: 'PDF', extensions: ['pdf'] }]
      }
      const result = owner ? await dialog.showSaveDialog(owner, options) : await dialog.showSaveDialog(options)
      if (result.canceled || !result.filePath) return null
      await writeFile(result.filePath, pdf)
      return result.filePath
    })
  )

  handle(IPC.cloudStatus, () => cloud.status)
  handle(IPC.cloudSignIn, (_event, email, password) =>
    cloud.signIn(z.string().max(320).parse(email), z.string().max(200).parse(password))
  )
  handle(IPC.cloudSignOut, () => cloud.signOut())
  handle(IPC.cloudSync, () => cloud.sync())
  handle(IPC.cloudFindSession, () => cloud.findSession())
  handle(IPC.cloudUseSession, () => cloud.useSession())
  handle(IPC.cloudAdopt, () => cloud.adopt())
  handle(IPC.cloudShare, (_event, id, names) => cloud.share(contestId.parse(id), z.boolean().nullable().parse(names)))
  handle(IPC.cloudKeep, (_event, id, copy, version) =>
    cloud.keep(contestId.parse(id), contestId.parse(copy), z.enum(['here', 'other']).parse(version))
  )

  handle(IPC.updateStatus, () => updater.status)
  handle(IPC.checkForUpdates, () => updater.check(true))
  handle(IPC.installUpdate, () => updater.install())
  handle(IPC.openLink, (_event, target) => {
    void shell.openExternal(LINKS[linkTarget.parse(target)])
  })
  handle(IPC.reportBug, (_event, context) => {
    const device = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'macos' : 'linux'
    void shell.openExternal(bugReportUrl({ ...reportContext.parse(context), version: app.getVersion(), device }))
  })
}

function safeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim() || 'concours'
}

// ---------------------------------------------------------------------------
// Démarrage
// ---------------------------------------------------------------------------

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.on('web-contents-created', (_event, contents) => {
    // Les liens externes éventuels s'ouvrent dans le navigateur, jamais dans l'application.
    contents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('https://')) void shell.openExternal(url)
      return { action: 'deny' }
    })
  })

  void app.whenReady().then(async () => {
    // Pas de barre de menus, comme l'ancienne version (macOS garde le menu standard pour copier/coller).
    if (process.platform !== 'darwin') Menu.setApplicationMenu(null)
    loadErrors = await store.load()
    registerIpc()
    createMainWindow()
    updater.start()
    cloud.start()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
