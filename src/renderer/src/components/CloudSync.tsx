import { useRef } from 'react'
import { faCloud, faCloudArrowUp, faCodeCompare, faLaptop, faTriangleExclamation } from '@fortawesome/free-solid-svg-icons'
import type { ContestFile } from '@engine/index'
import { replay } from '@engine/index'
import type { CloudStatus } from '@shared/api'
import { t } from '@shared/i18n'
import { moreAdvanced, progress } from '@shared/versions'
import { DialogFrame, type useDialogs } from '../lib/dialogs'
import { entriesLabel, stepLabel } from '../lib/format'
import { Icon } from './ui'

/** États où plus rien ne part vers le compte, ou pas tout. */
const PROBLEMS: CloudStatus['state'][] = ['offline', 'signin', 'full', 'outdated', 'error']

/** État de l'enregistrement en ligne en une phrase. */
export function cloudMessage(state: CloudStatus['state']): string {
  // « Pas de réponse » : l'appareil n'a pas d'internet, ou c'est le compte qui ne répond pas.
  if (state === 'offline') return t(navigator.onLine ? 'cloud_state_unreachable' : 'cloud_state_offline')
  return t(`cloud_state_${state}`)
}

/** Sur la carte d'un concours : est-il bien enregistré en ligne ? Rien sans compte. */
export function ContestSync({ file, cloud }: { file: ContestFile; cloud: CloudStatus | null }) {
  if (!cloud?.email) return null
  const saved = cloud.saved[file.id]
  const [icon, key] =
    saved === null
      ? [faLaptop, 'cloud_contest_local']
      : saved === file.updatedAt
        ? [faCloud, 'cloud_contest_saved']
        : [faCloudArrowUp, PROBLEMS.includes(cloud.state) ? 'cloud_contest_waiting' : 'cloud_contest_sending']
  return (
    <span className="pane-sync">
      <Icon icon={icon} size={14} />
      {t(key)}
    </span>
  )
}

/** Bandeau rouge en haut de l'écran tant que l'enregistrement en ligne ne marche pas. */
export function CloudNotice({ cloud, onSignIn }: { cloud: CloudStatus | null; onSignIn: () => void }) {
  // Pendant un nouvel essai, le bandeau reste en place : l'écran ne doit pas sauter à chaque saisie.
  const problem = useRef<CloudStatus['state'] | null>(null)
  if (!cloud?.email) problem.current = null
  else if (cloud.state !== 'syncing') problem.current = PROBLEMS.includes(cloud.state) ? cloud.state : null
  if (!problem.current) return null

  const signIn = problem.current === 'signin'
  return (
    <div className="cloud-notice">
      <Icon icon={faTriangleExclamation} size={20} />
      <p role="status">
        <strong>{t('cloud_notice_title')}</strong> {cloudMessage(problem.current)}
      </p>
      <button
        type="button"
        className="btn outline-light"
        disabled={cloud?.state === 'syncing'}
        onClick={() => (signIn ? onSignIn() : void window.pm.cloudSync())}
      >
        {t(signIn ? 'cloud_reconnect' : 'cloud_retry')}
      </button>
    </div>
  )
}

function describeVersion(file: ContestFile): string {
  const state = replay(file)
  const { results } = progress(file)
  const parts = [stepLabel(state), entriesLabel(state)]
  if (results > 0) parts.push(t(results > 1 ? 'cloud_version_results' : 'cloud_version_result', { count: results }))
  const date = new Date(file.updatedAt).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
  return `${parts.join(', ')}. ${t('cloud_version_date', { date })}`
}

const versionLabel = (key: string, best: boolean): string => (best ? t('cloud_version_best', { version: t(key) }) : t(key))

/**
 * Le même concours a changé ici et ailleurs : les deux versions sont déjà gardées, la personne choisit la bonne.
 * Fermer sans choisir garde les deux : rien n'est jamais effacé sans qu'elle l'ait demandé.
 */
export async function chooseVersion(dialogs: ReturnType<typeof useDialogs>, copy: CloudStatus['copies'][number]): Promise<void> {
  const { contests } = await window.pm.listContests()
  const mine = contests.find(({ id }) => id === copy.id)
  const other = contests.find(({ id }) => id === copy.copy)
  if (!mine || !other) return
  const best = moreAdvanced(mine, other)
  const choice = await new Promise<number>((resolve) => {
    dialogs.open((close) => {
      const answer = (index: number) => {
        close()
        resolve(index)
      }
      return (
        <DialogFrame
          type="primary"
          icon={faCodeCompare}
          wide
          title={t('cloud_copy_title')}
          messages={[t('cloud_copy_message', { name: mine.name })]}
          buttons={[
            { label: versionLabel('cloud_version_here', best === 'first'), caption: describeVersion(mine), style: 'choice', icon: faLaptop },
            { label: versionLabel('cloud_version_other', best === 'second'), caption: describeVersion(other), style: 'choice', icon: faCloud },
            { label: t('cloud_version_both'), style: 'flat' }
          ]}
          onButton={answer}
          onDismiss={() => answer(2)}
        />
      )
    })
  })
  if (choice === 2) return
  const lessAdvanced = best !== null && (choice === 0) !== (best === 'first')
  const sure = await dialogs.confirm(lessAdvanced ? 'danger' : 'primary', t('cloud_version_sure_title'), [
    t(lessAdvanced ? 'cloud_version_sure_less' : 'cloud_version_sure')
  ])
  if (sure) dialogs.check(await window.pm.cloudKeep(copy.id, copy.copy, choice === 0 ? 'here' : 'other'))
}
