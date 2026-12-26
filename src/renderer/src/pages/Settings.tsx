import { useEffect, useRef } from 'react'
import { faRotate } from '@fortawesome/free-solid-svg-icons'
import { faGithub } from '@fortawesome/free-brands-svg-icons'
import { t } from '@shared/i18n'
import { Account } from '../components/Account'
import { UPDATE_RESULT, useUpdateStatus } from '../components/UpdatePanel'
import { Icon } from '../components/ui'
import { analyticsAvailable, setConsent, useConsent } from '../lib/analytics'

/** Version installée, recherche d'une mise à jour et code du projet. */
function About() {
  const status = useUpdateStatus()
  if (!status) return null
  const result = UPDATE_RESULT[status.state]
  const canCheck = ['idle', 'up-to-date', 'error'].includes(status.state)
  return (
    <section className="settings-card card" aria-labelledby="settings-about">
      <h2 id="settings-about">{t('settings_about')}</h2>
      <p className="settings-version" role="status">
        {t('update_version', { version: status.current })}
        {result && ` · ${t(result)}`}
      </p>
      <div className="settings-actions">
        {canCheck && (
          <button type="button" className="btn outline-secondary" onClick={() => void window.pm.checkForUpdates()}>
            <Icon icon={faRotate} />
            {t('update_check')}
          </button>
        )}
        <button type="button" className="btn outline-secondary" onClick={() => void window.pm.openLink('repository')}>
          <Icon icon={faGithub} />
          {t('first_run_github')}
        </button>
      </div>
    </section>
  )
}

export function Settings() {
  const consent = useConsent()
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    heading.current?.focus()
  }, [])

  return (
    <div className="settings scroll">
      <h1 ref={heading} tabIndex={-1}>{t('settings_title')}</h1>
      <Account />
      <About />
      {analyticsAvailable && (
        <section className="settings-card card" aria-labelledby="settings-analytics">
          <h2 id="settings-analytics">{t('analytics_details_title')}</h2>
          <label className="form-switch">
            <input
              type="checkbox"
              checked={consent === 'granted'}
              onChange={(event) => setConsent(event.currentTarget.checked ? 'granted' : 'denied')}
            />
            {t('analytics_toggle')}
          </label>
          <p>{t('settings_analytics_scope')}</p>
          <details>
            <summary>{t('analytics_more')}</summary>
            <p>{t('analytics_data')}</p>
            <p>{t('analytics_privacy')}</p>
          </details>
        </section>
      )}
    </div>
  )
}
