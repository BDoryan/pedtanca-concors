import { useEffect, useRef } from 'react'
import { t } from '@shared/i18n'
import { setConsent, useConsent } from '../lib/analytics'

export function Settings() {
  const consent = useConsent()
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    heading.current?.focus()
  }, [])

  return (
    <div className="settings scroll">
      <h1 ref={heading} tabIndex={-1}>{t('settings_title')}</h1>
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
    </div>
  )
}
