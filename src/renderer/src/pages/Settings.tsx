import { useEffect, useRef } from 'react'
import { faRotate, faShareNodes } from '@fortawesome/free-solid-svg-icons'
import { faGithub } from '@fortawesome/free-brands-svg-icons'
import { t } from '@shared/i18n'
import { Account } from '../components/Account'
import { rememberShared } from '../components/Reminders'
import { SettingsRow } from '../components/SettingsRow'
import { UPDATE_RESULT, useUpdateStatus } from '../components/UpdatePanel'
import { Icon } from '../components/ui'
import { analyticsAvailable, setConsent, useConsent } from '../lib/analytics'
import { useDialogs } from '../lib/dialogs'
import { openShare } from '../lib/share'

/** Statistiques d'utilisation : le seul choix sur les données, hors compte. */
function Privacy() {
  const consent = useConsent()
  return (
    <section className="settings-card card" aria-labelledby="settings-privacy">
      <h2 id="settings-privacy">{t('settings_privacy')}</h2>
      <label className="settings-row">
        <span className="settings-row-copy">
          <strong id="settings-analytics">{t('analytics_toggle')}</strong>
          <span id="settings-analytics-scope">{t('settings_analytics_scope')}</span>
        </span>
        <span className="form-switch">
          <input
            type="checkbox"
            aria-labelledby="settings-analytics"
            aria-describedby="settings-analytics-scope"
            checked={consent === 'granted'}
            onChange={(event) => setConsent(event.currentTarget.checked ? 'granted' : 'denied')}
          />
        </span>
      </label>
      <details>
        <summary>{t('analytics_more')}</summary>
        <p>{t('analytics_data')}</p>
        <p>{t('analytics_privacy')}</p>
      </details>
    </section>
  )
}

/** Version installée, recherche d'une mise à jour, partage et code du projet. */
function About() {
  const dialogs = useDialogs()
  const status = useUpdateStatus()
  if (!status) return null
  const result = UPDATE_RESULT[status.state]
  const canCheck = ['idle', 'up-to-date', 'error'].includes(status.state)
  return (
    <section className="settings-card card" aria-labelledby="settings-about">
      <h2 id="settings-about">{t('settings_about')}</h2>
      <SettingsRow title={t('update_version', { version: status.current })} text={result ? t(result) : status.state === 'disabled' ? undefined : t('settings_updates')} live>
        {canCheck && (
          <button type="button" className="btn outline-secondary" onClick={() => void window.pm.checkForUpdates()}>
            <Icon icon={faRotate} />
            {t('update_check')}
          </button>
        )}
      </SettingsRow>
      <SettingsRow title={t('settings_share')} text={t('settings_share_text')}>
        <button type="button" className="btn outline-secondary" onClick={() => openShare(dialogs, t('close'), rememberShared)}>
          <Icon icon={faShareNodes} />
          {t('share_action')}
        </button>
      </SettingsRow>
      <SettingsRow title={t('first_run_open_title')} text={t('settings_code')}>
        <button type="button" className="btn outline-secondary" onClick={() => void window.pm.openLink('repository')}>
          <Icon icon={faGithub} />
          {t('first_run_github')}
        </button>
      </SettingsRow>
    </section>
  )
}

/** `signIn` : la personne a cliqué sur « Se connecter », le formulaire est prêt à remplir. */
export function Settings({ signIn }: { signIn: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (!signIn) heading.current?.focus()
  }, [signIn])

  return (
    <div className="settings scroll">
      <h1 ref={heading} tabIndex={-1}>{t('settings_title')}</h1>
      <Account focus={signIn} />
      {analyticsAvailable && <Privacy />}
      <About />
    </div>
  )
}
