import { useEffect } from 'react'
import { faCloudArrowUp } from '@fortawesome/free-solid-svg-icons'
import type { ContestFile } from '@engine/index'
import type { CloudStatus } from '@shared/api'
import { t } from '@shared/i18n'
import { nextReminder, remember, type ReminderMemory } from '@shared/reminders'
import { DialogFrame, useDialogs } from '../lib/dialogs'
import { openShare } from '../lib/share'

const KEY = 'pedtanca:reminders'
/** L'accueil s'affiche d'abord : qui sait où aller n'est pas interrompu. */
const DELAY = 2_500

function read(): ReminderMemory | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as ReminderMemory
  } catch {
    // Impossible de retenir ce qui a été montré : mieux vaut ne rien montrer.
    return null
  }
}

function write(memory: ReminderMemory): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(memory))
    return true
  } catch {
    return false
  }
}

/** Partagé, depuis un rappel ou depuis les Paramètres : on ne le demandera plus. */
export function rememberShared(): void {
  const memory = read()
  if (memory) write({ ...memory, share: { times: 0, last: new Date().toISOString(), ...memory.share, done: true } })
}

/** Rappels de l'accueil (voir @shared/reminders). `ready` : l'accueil est affiché, sans autre question en attente. */
export function useReminders(ready: boolean, contests: ContestFile[], cloud: CloudStatus | null, onAccount: () => void): void {
  const dialogs = useDialogs()
  const connected = cloud ? Boolean(cloud.email) : null

  useEffect(() => {
    if (!ready || connected === null) return
    const timer = setTimeout(() => {
      const memory = read()
      // Sans internet, ni la connexion ni le partage ne serviraient.
      if (!memory || !navigator.onLine || document.querySelector('[role="dialog"]')) return
      const reminder = nextReminder(contests, connected, memory, new Date())
      if (!reminder || !write(remember(memory, reminder, new Date()))) return
      if (reminder === 'share') return openShare(dialogs, t('reminder_later'), rememberShared)
      dialogs.open((close) => (
        <DialogFrame
          type="primary"
          icon={faCloudArrowUp}
          title={t('reminder_account_title')}
          messages={[t('reminder_account_message'), t('reminder_account_optional')]}
          buttons={[
            { label: t('reminder_account_action'), style: 'info' },
            { label: t('reminder_later'), style: 'flat' }
          ]}
          onButton={(index) => {
            close()
            if (index === 0) onAccount()
          }}
          onDismiss={close}
        />
      ))
    }, DELAY)
    return () => clearTimeout(timer)
    // onAccount change à chaque affichage : il ne doit pas relancer l'attente.
  }, [ready, contests, connected, dialogs])
}
