import { useEffect, useState, type FormEvent } from 'react'
import { faCloud, faCloudArrowUp, faRightToBracket, faTriangleExclamation, type IconDefinition } from '@fortawesome/free-solid-svg-icons'
import type { CloudStatus, Result } from '@shared/api'
import { t } from '@shared/i18n'
import { useCloud } from '../lib/cloud'
import { useDialogs } from '../lib/dialogs'
import { Icon } from './ui'

type State = CloudStatus['state']

/** Ligne du menu : un mot sur l'état du compte, et l'accès à ses réglages. */
export function accountSummary(status: CloudStatus | null): { label: string; icon: IconDefinition } {
  const state = status?.state ?? 'off'
  if (state === 'off') return { label: t('cloud_sign_in'), icon: faRightToBracket }
  if (state === 'syncing') return { label: t('cloud_short_syncing'), icon: faCloudArrowUp }
  if (state === 'synced' || state === 'offline') return { label: t(`cloud_short_${state}`), icon: faCloud }
  return { label: t(state === 'signin' ? 'cloud_short_signin' : 'cloud_short_problem'), icon: faTriangleExclamation }
}

const NEEDS_ATTENTION: State[] = ['signin', 'full', 'outdated', 'error']

function SignIn({ email: known }: { email: string }) {
  const [email, setEmail] = useState(known)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    const result = await window.pm.cloudSignIn(email, password)
    setBusy(false)
    if (!result.ok) setError(t(result.error.key, result.error.params))
  }

  return (
    <form className="account-form" onSubmit={(event) => void submit(event)}>
      <div className="field">
        <label className="form-label" htmlFor="account-email">
          {t('cloud_email')}
        </label>
        <input
          id="account-email"
          className="form-control"
          type="email"
          autoComplete="username"
          required
          maxLength={320}
          value={email}
          onChange={(event) => setEmail(event.currentTarget.value)}
        />
      </div>
      <div className="field">
        <label className="form-label" htmlFor="account-password">
          {t('cloud_password')}
        </label>
        <input
          id="account-password"
          className="form-control"
          type="password"
          autoComplete="current-password"
          required
          maxLength={128}
          value={password}
          onChange={(event) => setPassword(event.currentTarget.value)}
        />
      </div>
      <p className="account-error" role="alert">
        {error}
      </p>
      <div className="settings-actions">
        <button type="submit" className="btn" disabled={busy}>
          {t(busy ? 'cloud_signing_in' : 'cloud_sign_in')}
        </button>
        <button type="button" className="btn outline-secondary" onClick={() => void window.pm.openLink('signUp')}>
          {t('cloud_sign_up')}
        </button>
        <button type="button" className="account-link" onClick={() => void window.pm.openLink('forgottenPassword')}>
          {t('cloud_forgotten')}
        </button>
      </div>
    </form>
  )
}

/** Compte facultatif : connexion, état de la copie en ligne, déconnexion. */
export function Account() {
  const dialogs = useDialogs()
  const status = useCloud()
  const [otherAccount, setOtherAccount] = useState(false)
  const [busy, setBusy] = useState(false)
  const connected = Boolean(status?.email)

  // Seulement ici, et pas à chaque ouverture : sans compte, Concors n'appelle pas l'API de lui-même.
  // Sur ordinateur, l'application ne partage pas la connexion du navigateur : il n'y a rien à chercher.
  useEffect(() => {
    if (window.pm.platform === 'web') void window.pm.cloudFindSession()
  }, [])

  if (!status) return null

  const act = async (action: () => Promise<Result<null>>) => {
    setBusy(true)
    dialogs.check(await action())
    setBusy(false)
  }
  const signOut = async () => {
    if (await dialogs.confirm('primary', t('cloud_sign_out_title'), [t('cloud_sign_out_message')])) {
      setOtherAccount(true)
      await act(() => window.pm.cloudSignOut())
    }
  }

  return (
    <section className="settings-card card" aria-labelledby="settings-account">
      <h2 id="settings-account">{t('cloud_title')}</h2>
      {!connected && (
        <>
          <p>{t('cloud_intro')}</p>
          <p>{t('cloud_content')}</p>
          {status.suggested && !otherAccount ? (
            <>
              <p className="account-who">
                {t('cloud_suggested')} <strong>{status.suggested}</strong>
              </p>
              <div className="settings-actions">
                <button type="button" className="btn" disabled={busy} onClick={() => void act(() => window.pm.cloudUseSession())}>
                  {t('cloud_use_session')}
                </button>
                <button type="button" className="btn outline-secondary" onClick={() => setOtherAccount(true)}>
                  {t('cloud_other_account')}
                </button>
              </div>
            </>
          ) : (
            <SignIn email="" />
          )}
        </>
      )}
      {connected && (
        <>
          <p className="account-who">
            {t('cloud_connected')} <strong>{status.email}</strong>
          </p>
          <p className={`account-state${NEEDS_ATTENTION.includes(status.state) ? ' attention' : ''}`} role="status">
            <Icon icon={accountSummary(status).icon} />
            {t(`cloud_state_${status.state}`)}
          </p>
          {status.elsewhere > 0 && (
            <p>{status.elsewhere === 1 ? t('cloud_elsewhere_one') : t('cloud_elsewhere', { count: status.elsewhere })}</p>
          )}
          {status.state === 'signin' && <SignIn email={status.email ?? ''} />}
          <div className="settings-actions">
            {status.state !== 'signin' && (
              <button
                type="button"
                className="btn outline-secondary"
                disabled={status.state === 'syncing'}
                onClick={() => void window.pm.cloudSync()}
              >
                {t('cloud_sync')}
              </button>
            )}
            <button type="button" className="btn outline-secondary" onClick={() => void window.pm.openLink('account')}>
              {t('cloud_manage')}
            </button>
            <button type="button" className="btn outline-secondary" disabled={busy} onClick={() => void signOut()}>
              {t('cloud_sign_out')}
            </button>
          </div>
        </>
      )}
    </section>
  )
}
