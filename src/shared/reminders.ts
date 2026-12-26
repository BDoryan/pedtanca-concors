import { replay, type ContestFile } from '../engine'

/**
 * Petits rappels de l'accueil : « Saviez-vous ? » pour le compte, puis « Concors vous plaît ? » pour le partage.
 * Ils doivent rester rares : jamais un jour de concours, jamais deux dans la même semaine, et trois fois au plus
 * chacun, à un mois d'intervalle. Rien n'est envoyé : ce qui a été montré est retenu sur l'appareil.
 */
export type Reminder = 'account' | 'share'

export interface ReminderMemory {
  /** Date du dernier rappel affiché, quel qu'il soit. */
  last?: string
  account?: Shown
  share?: Shown
}
interface Shown {
  times: number
  last: string
  /** La personne a partagé : on ne demande plus. */
  done?: boolean
}

const DAY = 24 * 60 * 60 * 1000
const TIMES = 3
const AGAIN = 30 * DAY
const BETWEEN = 7 * DAY
/** Temps passé depuis le premier concours : assez pour s'être fait un avis. */
const AFTER: Record<Reminder, number> = { account: 2 * DAY, share: 10 * DAY }

export function nextReminder(contests: ContestFile[], connected: boolean, memory: ReminderMemory, now: Date): Reminder | null {
  const since = (date: string | undefined): number => (date ? now.getTime() - Date.parse(date) : Infinity)
  if (contests.length === 0 || since(memory.last) < BETWEEN) return null

  // Un concours d'essai ne compte pas : seul un vrai concours terminé dit que le logiciel a servi.
  const real = contests.filter((contest) => !contest.actions.some((action) => action.type === 'simulate'))
  const status = new Map(contests.map((contest) => [contest, replay(contest).status]))
  if (contests.some((contest) => status.get(contest) !== 'FINISH' && since(contest.updatedAt) < DAY)) return null

  const age = Math.max(...real.map((contest) => since(contest.createdAt)))
  const due = (reminder: Reminder): boolean => {
    const shown = memory[reminder]
    return age >= AFTER[reminder] && !shown?.done && (shown?.times ?? 0) < TIMES && since(shown?.last) >= AGAIN
  }
  if (!connected && due('account')) return 'account'
  if (real.some((contest) => status.get(contest) === 'FINISH') && due('share')) return 'share'
  return null
}

export function remember(memory: ReminderMemory, reminder: Reminder, now: Date): ReminderMemory {
  const last = now.toISOString()
  return { ...memory, last, [reminder]: { ...memory[reminder], times: (memory[reminder]?.times ?? 0) + 1, last } }
}
