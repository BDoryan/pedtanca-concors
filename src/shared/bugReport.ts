/**
 * Formulaire « Un problème ? Une idée ? » du site : il se remplit sans compte. Concors y indique d'avance de quoi
 * comprendre le problème, dans des cases visibles que la personne peut effacer avant l'envoi. Jamais un nom.
 */
const FORM = 'https://www.pedtanca.fr/signaler/'

export type BugReportDevice = 'web' | 'windows' | 'macos' | 'linux'

/** Ce que l'écran sait et que l'application ne sait pas. */
export interface BugReportContext {
  /** Taille de la fenêtre : « 1440 × 900 ». */
  screen: string
  /** Concours ouvert, sans son nom : « Doublette, en 4 parties, 12 équipes, Tour numéro 2 ». */
  contest?: string
}

const DEVICES: Record<Exclude<BugReportDevice, 'web'>, string> = {
  windows: 'Ordinateur Windows, application',
  macos: 'Ordinateur Mac, application',
  linux: 'Ordinateur Linux, application'
}

const find = (agent: string, names: [RegExp, string][]): string | undefined => names.find(([pattern]) => pattern.test(agent))?.[1]

/** « Windows, navigateur Firefox ». L'ordre compte : Edge se présente aussi comme Chrome, et Chrome comme Safari. */
function browser(agent: string): string {
  const system = find(agent, [[/Android/, 'Android'], [/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Windows/, 'Windows'], [/Mac OS X/, 'Mac'], [/Linux/, 'Linux']])
  const name = find(agent, [[/Edg/, 'Edge'], [/Firefox|FxiOS/, 'Firefox'], [/SamsungBrowser/, 'Samsung'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']])
  return [system, name ? `navigateur ${name}` : 'navigateur web'].filter(Boolean).join(', ')
}

export function bugReportUrl(info: BugReportContext & { version: string; device: BugReportDevice; agent?: string }): string {
  const device = info.device === 'web' ? browser(info.agent ?? '') : DEVICES[info.device]
  const params = new URLSearchParams({ version: info.version.slice(0, 40), appareil: `${device}, écran ${info.screen}`.slice(0, 120) })
  if (info.contest) params.set('concours', info.contest.slice(0, 120))
  return `${FORM}?${params.toString()}`
}
