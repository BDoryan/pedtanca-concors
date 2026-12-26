import { useEffect, useState } from 'react'
import { faArrowRotateRight, faCircleCheck, faDesktop, faDownload } from '@fortawesome/free-solid-svg-icons'
import type { UpdateStatus } from '@shared/api'
import { t } from '@shared/i18n'
import { LINKS } from '@shared/links'
import { IMAGES } from '../lib/icons'
import { Icon } from './ui'

/** Version installée et état de la mise à jour, partagés par le menu et les paramètres. */
export function useUpdateStatus(): UpdateStatus | null {
  const [status, setStatus] = useState<UpdateStatus | null>(null)
  useEffect(() => {
    let active = true
    void window.pm.getUpdateStatus().then((initial) => {
      if (active) setStatus(initial)
    })
    const unsubscribe = window.pm.onUpdateChanged(setStatus)
    return () => {
      active = false
      unsubscribe()
    }
  }, [])
  return status
}

/** Bloc mis en avant quand une nouvelle version se télécharge, est prête ou est à télécharger. */
function UpdateNotice({ status }: { status: UpdateStatus }) {
  switch (status.state) {
    case 'downloading':
      return (
        <div className="update-notice" role="status">
          <div className="update-notice-title">
            <Icon icon={faDownload} />
            {t('update_downloading_title', { version: status.version })}
          </div>
          <div className="update-progress" aria-hidden="true">
            <span style={{ width: `${status.percent}%` }} />
          </div>
          <div className="update-notice-caption">{t('update_downloading', { percent: String(status.percent) })}</div>
        </div>
      )
    case 'ready':
      return (
        <div className="update-notice" role="status">
          <div className="update-notice-title">
            <Icon icon={faCircleCheck} />
            {t('update_ready_title', { version: status.version })}
          </div>
          <div className="update-notice-caption">
            {t(window.pm.platform === 'web' ? 'update_ready_caption_web' : 'update_ready_caption')}
          </div>
          <button type="button" className="btn warning sm block" onClick={() => void window.pm.installUpdate()}>
            <Icon icon={faArrowRotateRight} />
            {t('update_restart')}
          </button>
        </div>
      )
    case 'available':
      return (
        <div className="update-notice" role="status">
          <div className="update-notice-title">
            <Icon icon={faDownload} />
            {t('update_available_title', { version: status.version })}
          </div>
          <div className="update-notice-caption">{t('update_available_caption')}</div>
          <button type="button" className="btn warning sm block" onClick={() => void window.pm.installUpdate()}>
            <Icon icon={faDownload} />
            {t('update_download')}
          </button>
        </div>
      )
    default:
      return null
  }
}

export const UPDATE_RESULT: Partial<Record<UpdateStatus['state'], string>> = {
  checking: 'update_checking',
  'up-to-date': 'update_up_to_date',
  error: 'update_error'
}

/** Version web : installation proposée par le navigateur (Chrome, Edge, Android). */
function useInstallAvailable(): boolean {
  const [available, setAvailable] = useState(false)
  useEffect(() => window.pm.onInstallAvailable?.(setAvailable), [])
  return available
}

/** Pied de la barre latérale : une mise à jour s'il y en a une, puis la suite PedTanca et la version. */
export function UpdatePanel() {
  const status = useUpdateStatus()
  const installAvailable = useInstallAvailable()
  if (!status) return null

  return (
    <section className="update-panel" aria-label={t('update_section')}>
      {installAvailable && (
        <button type="button" className="btn outline-light sm block" onClick={() => void window.pm.installApp?.()}>
          <Icon icon={faDesktop} />
          {t('install_app')}
        </button>
      )}
      <UpdateNotice status={status} />
      <div className="app-credits">
        <a
          className="app-suite"
          href={LINKS.pedtanca}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(event) => {
            if (window.pm.platform === 'desktop') {
              event.preventDefault()
              void window.pm.openLink('pedtanca')
            }
          }}
        >
          <span>{t('app_powered_by')}</span>
          <img src={IMAGES.pedtancaLogoDark} alt={t('app_suite_name')} />
        </a>
        <span className="app-version">{t('update_version', { version: status.current })}</span>
      </div>
    </section>
  )
}
