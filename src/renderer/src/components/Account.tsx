import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  faCircleCheck,
  faCloud,
  faCloudArrowUp,
  faRightToBracket,
  faTriangleExclamation,
  type IconDefinition
} from '@fortawesome/free-solid-svg-icons'
import type { CloudStatus, Result } from '@shared/api'
import { t } from '@shared/i18n'
import { useCloud } from '../lib/cloud'
import { useDialogs } from '../lib/dialogs'
import { cloudMessage } from './CloudSync'
import { SettingsRow } from './SettingsRow'
import { Icon } from './ui'

const ATTENTION: CloudStatus['state'][] = ['signin', 'full', 'outdated', 'error']

/** État de l'enregistrement en ligne en un ou deux mots, avec son icône. */
function summary(state: CloudStatus['state']): { label: string; icon: IconDefinition } {
  if (state === 'syncing') return { label: t('cloud_short_syncing'), icon: faCloudArrowUp }
  if (ATTENTION.includes(state)) {
    return { label: t(state === 'signin' ? 'cloud_short_signin' : 'cloud_short_problem'), icon: faTriangleExclamation }
  }
  return { label: t(state === 'offline' ? 'cloud_short_offline' : 'cloud_short_synced'), icon: faCloud }
}

function Initial({ name }: { name: string }) {
  return (
    <span className="account-initial" aria-hidden="true">
      {name.charAt(0).toUpperCase()}
    </span>
  )
}

/** Bas du menu : qui est connecté et si tout est enregistré, ou de quoi se connecter. */
export function SidebarAccount({ status, collapsed, onOpen }: { status: CloudStatus | null; collapsed: boolean; onOpen: () => void }) {
  if (!status) return null
  if (!status.email) {
    return (
      <button type="button" className="sidebar-link" title={collapsed ? t('cloud_sign_in') : undefined} onClick={onOpen}>
        <Icon icon={faRightToBracket} />
        <span className="sidebar-label">{t('cloud_sign_in')}</span>
      </button>
    )
  }
  const name = status.name || status.email
  const { label, icon } = summary(status.state)
  const calm = status.state === 'synced' || status.state === 'syncing'
  const full = `${t('cloud_signed_in_as', { name })}. ${label}`
  return (
    <button type="button" className="sidebar-account" title={full} aria-label={full} onClick={onOpen}>
      <Initial name={name} />
      <span className="sidebar-account-copy">
        <span>{calm ? t('cloud_connected') : label}</span>
        <strong>{name}</strong>
      </span>
      <Icon icon={icon} size={16} />
    </button>
  )
}

function SignIn({ email: known, focus }: { email: string; focus: boolean }) {
  const [email, setEmail] = useState(known)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const first = useRef<HTMLInputElement>(null)
  const second = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (focus) (known ? second : first).current?.focus()
  }, [focus, known])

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
          ref={first}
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
          ref={second}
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
      <button type="submit" className="btn block" disabled={busy}>
        {t(busy ? 'cloud_signing_in' : 'cloud_sign_in')}
      </button>
      <p className="account-error" role="alert">
        {error}
      </p>
      <button type="button" className="account-link" onClick={() => void window.pm.openLink('forgottenPassword')}>
        {t('cloud_forgotten')}
      </button>
    </form>
  )
}

/** Pas connecté : à quoi sert le compte, et de quoi se connecter. */
function SignedOut({ status, focus }: { status: CloudStatus; focus: boolean }) {
  const dialogs = useDialogs()
  const [otherAccount, setOtherAccount] = useState(false)
  const [busy, setBusy] = useState(false)
  const suggested = otherAccount ? null : status.suggested

  // Seulement ici, et pas à chaque ouverture : sans compte, Concors n'appelle pas l'API de lui-même.
  // Sur ordinateur, l'application ne partage pas la connexion du navigateur : il n'y a rien à chercher.
  useEffect(() => {
    if (window.pm.platform === 'web') void window.pm.cloudFindSession()
  }, [])

  const useSession = async () => {
    setBusy(true)
    dialogs.check(await window.pm.cloudUseSession())
    setBusy(false)
  }

  return (
    <>
      <p>
        {t('cloud_intro')} {t('cloud_content')}
      </p>
      <ul className="account-benefits">
        {['cloud_benefit_devices', 'cloud_benefit_safe', 'cloud_benefit_optional'].map((key) => (
          <li key={key}>
            <Icon icon={faCircleCheck} />
            {t(key)}
          </li>
        ))}
      </ul>
      {suggested ? (
        <SettingsRow mark={<Initial name={suggested} />} title={suggested} text={t('cloud_suggested')}>
          <button type="button" className="btn" disabled={busy} onClick={() => void useSession()}>
            {t('cloud_use_session')}
          </button>
          <button type="button" className="btn outline-secondary" onClick={() => setOtherAccount(true)}>
            {t('cloud_other_account')}
          </button>
        </SettingsRow>
      ) : (
        <>
          <SignIn email="" focus={focus} />
          <SettingsRow title={t('cloud_no_account')} text={t('cloud_no_account_text')}>
            <button type="button" className="btn outline-secondary" onClick={() => void window.pm.openLink('signUp')}>
              {t('cloud_sign_up')}
            </button>
          </SettingsRow>
        </>
      )}
    </>
  )
}

function SignedIn({ status, focus }: { status: CloudStatus; focus: boolean }) {
  const dialogs = useDialogs()
  const [busy, setBusy] = useState(false)
  const email = status.email ?? ''
  const { icon } = summary(status.state)

  const signOut = async () => {
    if (!(await dialogs.confirm('primary', t('cloud_sign_out_title'), [
      t('cloud_sign_out_message'),
      ...(Object.keys(status.shares).length > 0 ? [t('follow_sign_out')] : [])
    ]))) return
    setBusy(true)
    const result: Result<null> = await window.pm.cloudSignOut()
    setBusy(false)
    dialogs.check(result)
  }

  const adopt = async () => {
    const name = status.name || email
    if (!(await dialogs.confirm('primary', t('cloud_adopt_title'), [t('cloud_adopt_message', { name })]))) return
    setBusy(true)
    dialogs.check(await window.pm.cloudAdopt())
    setBusy(false)
  }

  return (
    <>
      <SettingsRow
        mark={<Initial name={status.name || email} />}
        title={status.name || email}
        text={status.name ? email : undefined}
      >
        <button type="button" className="btn outline-secondary" disabled={busy} onClick={() => void signOut()}>
          {t('cloud_sign_out')}
        </button>
      </SettingsRow>
      <SettingsRow
        live
        title={
          <span className={`account-state${ATTENTION.includes(status.state) ? ' attention' : ''}`}>
            {t('cloud_saving')}
            <Icon icon={icon} />
          </span>
        }
        text={cloudMessage(status.state)}
      >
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
      </SettingsRow>
      {status.state === 'signin' && <SignIn email={email} focus={focus} />}
      {status.elsewhere > 0 && (
        <SettingsRow
          title={status.elsewhere === 1 ? t('cloud_elsewhere_one') : t('cloud_elsewhere', { count: status.elsewhere })}
          text={t('cloud_elsewhere_text')}
        >
          <button type="button" className="btn outline-secondary" disabled={busy} onClick={() => void adopt()}>
            {t('cloud_adopt')}
          </button>
        </SettingsRow>
      )}
      <SettingsRow title={t('cloud_profile')} text={t('cloud_profile_text')}>
        <button type="button" className="btn outline-secondary" onClick={() => void window.pm.openLink('account')}>
          {t('cloud_manage')}
        </button>
      </SettingsRow>
    </>
  )
}

/** Compte facultatif : connexion, état de la copie en ligne, déconnexion. */
export function Account({ focus }: { focus: boolean }) {
  const status = useCloud()
  if (!status) return null
  return (
    <section className="settings-card card" aria-labelledby="settings-account">
      <h2 id="settings-account">{t('cloud_title')}</h2>
      {status.email ? <SignedIn status={status} focus={focus} /> : <SignedOut status={status} focus={focus} />}
    </section>
  )
}
