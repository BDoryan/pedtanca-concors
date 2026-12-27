import type { BugReportContext } from './bugReport'
import type { ContestAction, ContestConfiguration, ContestFile } from '../engine'
import type { LinkTarget } from './links'

/** Résultat d'un appel : les erreurs métier reviennent sous forme de clé de traduction. */
export type Result<T> =
  | { ok: true; value: T }
  | { ok: false; error: { key: string; params: Record<string, string> } }

export type PrintKind = 'confrontations' | 'confrontations-players' | 'ranking-teams' | 'ranking-players' | 'follow'
/** Par équipe (« parties », « ranking ») ou par joueur. */
export type PublicKind = 'parties' | 'parties-players' | 'ranking' | 'ranking-players'

export interface LoadError {
  fileName: string
}

/** Où en est la mise à jour automatique de l'application. */
export type UpdateState =
  | { state: 'disabled' } // hors application installée (développement, tests)
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'up-to-date' }
  | { state: 'available'; version: string } // macOS : à télécharger depuis la page de la version
  | { state: 'downloading'; version: string; percent: number }
  | { state: 'ready'; version: string } // installée à la fermeture ou au redémarrage
  | { state: 'error' }

export type UpdateStatus = UpdateState & { current: string }

/** Où en est la copie en ligne des concours (voir cloud.ts). */
export interface CloudStatus {
  /** Compte connecté dans Concors ; null : concours sur cet appareil seulement. */
  email: string | null
  /** Prénom et nom ; vide si le compte n'en a pas. */
  name: string
  /** signin : reconnexion nécessaire ; full : plus de place ; outdated : concours d'une version plus récente. */
  state: 'off' | 'syncing' | 'synced' | 'offline' | 'signin' | 'full' | 'outdated' | 'error'
  /** Déjà connecté sur le site avec cette adresse, mais pas encore dans Concors. */
  suggested: string | null
  /** Nombre de concours de l'appareil liés à un autre compte. */
  elsewhere: number
  /** Concours déjà en ligne : `updatedAt` de la version enregistrée. null : lié à un autre compte, il reste ici. */
  saved: Record<string, string | null>
  /** Concours changés sur deux appareils depuis l'ouverture : celui d'ici, et l'autre version gardée à côté. */
  copies: { id: string; copy: string }[]
  /** Concours que l'on peut suivre sur téléphone : le code de leur lien, et si les noms des joueurs y sont affichés. */
  shares: Record<string, { code: string; names: boolean }>
}

/** API exposée au rendu : par le preload dans Electron, par src/web/api.ts dans la version web. */
export interface PetanqueApi {
  /** « desktop » : application Electron ; « web » : version navigateur installable (PWA). */
  platform: 'desktop' | 'web'
  listContests(): Promise<{ contests: ContestFile[]; loadErrors: LoadError[] }>
  createContest(name: string, configuration: ContestConfiguration): Promise<Result<ContestFile>>
  dispatch(contestId: string, action: ContestAction): Promise<Result<ContestFile>>
  undo(contestId: string): Promise<Result<ContestFile>>
  redo(contestId: string): Promise<Result<ContestFile>>
  deleteContest(contestId: string): Promise<Result<null>>
  openPublicWindow(contestId: string, kind: PublicKind): Promise<void>
  openPrintPreview(contestId: string, kind: PrintKind): Promise<void>
  print(): Promise<void>
  printToPdf(defaultName: string): Promise<Result<string | null>>
  onContestChanged(listener: (contest: ContestFile) => void): () => void
  onContestDeleted(listener: (contestId: string) => void): () => void
  getUpdateStatus(): Promise<UpdateStatus>
  checkForUpdates(): Promise<void>
  installUpdate(): Promise<void>
  /** Ouvre le formulaire « Un problème ? Une idée ? » du site, déjà rempli de ce qui aide à comprendre. */
  reportBug(context: BugReportContext): Promise<void>
  /** Ouvre un lien du pied de menu dans le navigateur. */
  openLink(target: LinkTarget): Promise<void>
  onUpdateChanged(listener: (status: UpdateStatus) => void): () => void
  /** Compte PedTanca, facultatif : copie en ligne des concours. */
  getCloudStatus(): Promise<CloudStatus>
  onCloudChanged(listener: (status: CloudStatus) => void): () => void
  cloudSignIn(email: string, password: string): Promise<Result<null>>
  cloudSignOut(): Promise<Result<null>>
  cloudSync(): Promise<void>
  /** Cherche une connexion déjà ouverte sur le site (`suggested`), puis l'utilise si la personne le veut. */
  cloudFindSession(): Promise<void>
  /** Deux versions d'un concours : garde celle d'ici ou l'autre, et supprime la seconde. */
  cloudKeep(id: string, copy: string, version: 'here' | 'other'): Promise<Result<null>>
  cloudUseSession(): Promise<Result<null>>
  /** Enregistre aussi dans le compte connecté les concours liés à un autre compte. */
  cloudAdopt(): Promise<Result<null>>
  /** Suivi sur téléphone : avec ou sans les noms des joueurs ; null l'arrête. */
  cloudShare(id: string, names: boolean | null): Promise<Result<null>>
  /** Version web : sauvegarde d'un concours dans un fichier, et restauration. */
  exportContest?(contestId: string): Promise<Result<null>>
  importContest?(): Promise<Result<ContestFile | null>>
  /** Version web : installation proposée par le navigateur, quand elle est possible. */
  onInstallAvailable?(listener: (available: boolean) => void): () => void
  installApp?(): Promise<void>
}

export const IPC = {
  listContests: 'contests:list',
  createContest: 'contest:create',
  dispatch: 'contest:dispatch',
  undo: 'contest:undo',
  redo: 'contest:redo',
  deleteContest: 'contest:delete',
  openPublicWindow: 'window:public',
  openPrintPreview: 'window:print',
  print: 'print:run',
  printToPdf: 'print:pdf',
  contestChanged: 'contest:changed',
  contestDeleted: 'contest:deleted',
  updateStatus: 'update:status',
  checkForUpdates: 'update:check',
  installUpdate: 'update:install',
  updateChanged: 'update:changed',
  reportBug: 'bug:report',
  openLink: 'link:open',
  cloudStatus: 'cloud:status',
  cloudChanged: 'cloud:changed',
  cloudSignIn: 'cloud:sign-in',
  cloudSignOut: 'cloud:sign-out',
  cloudSync: 'cloud:sync',
  cloudFindSession: 'cloud:find-session',
  cloudUseSession: 'cloud:use-session',
  cloudKeep: 'cloud:keep',
  cloudAdopt: 'cloud:adopt',
  cloudShare: 'cloud:share'
} as const
