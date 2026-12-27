import { useState } from 'react'
import { faMobileScreenButton, faQrcode } from '@fortawesome/free-solid-svg-icons'
import type { ContestState } from '@engine/index'
import { followLink } from '@shared/following'
import { t } from '@shared/i18n'
import { useCloud } from '../lib/cloud'
import { DialogFrame, useDialogs, type DialogButton } from '../lib/dialogs'
import { QrCode } from './QrCode'

interface FollowDialogProps {
  state: ContestState
  close: () => void
  onSignIn: () => void
}

/** Numéros seulement, ou avec les noms : c'est l'organisateur qui décide de ce qui devient public. */
function NamesChoice({ value, disabled, onChange }: { value: boolean; disabled: boolean; onChange: (names: boolean) => void }) {
  return (
    <div className="follow-names">
      <h3 id="follow-names">{t('follow_names_label')}</h3>
      <div className="group-switch" role="group" aria-labelledby="follow-names">
        {[false, true].map((names) => (
          <button key={String(names)} type="button" aria-pressed={names === value} disabled={disabled} onClick={() => onChange(names)}>
            {t(names ? 'follow_names_on' : 'follow_names_off')}
          </button>
        ))}
      </div>
      <p>{t(value ? 'follow_names_on_text' : 'follow_names_off_text')}</p>
    </div>
  )
}

/** « QR code » : active le suivi sur téléphone, puis montre le code à scanner ou à imprimer. */
export function FollowDialog({ state, close, onSignIn }: FollowDialogProps) {
  const dialogs = useDialogs()
  const cloud = useCloud()
  const [names, setNames] = useState(false)
  const [busy, setBusy] = useState(false)
  if (!cloud) return null
  const share = cloud.shares[state.id]

  const apply = async (next: boolean | null) => {
    setBusy(true)
    dialogs.check(await window.pm.cloudShare(state.id, next))
    setBusy(false)
  }

  const stop = async () => {
    if (await dialogs.confirm('danger', t('follow_stop_title'), [t('follow_stop_message')])) await apply(null)
  }

  const copy = async (link: string) => {
    const copied = await navigator.clipboard.writeText(link).then(() => true, () => false)
    void dialogs.message(copied ? 'success' : 'primary', t(copied ? 'share_copied' : 'share_copy_manual'), [link])
  }

  if (!cloud.email) {
    return (
      <DialogFrame
        type="primary"
        icon={faMobileScreenButton}
        title={t('follow_title')}
        messages={[t('follow_intro'), t('follow_sign_in')]}
        buttons={[
          { label: t('cloud_sign_in'), style: 'info' },
          { label: t('cancel'), style: 'flat' }
        ]}
        onButton={(index) => {
          close()
          if (index === 0) onSignIn()
        }}
        onDismiss={close}
      />
    )
  }

  if (!share) {
    const elsewhere = cloud.saved[state.id] === null
    const buttons: DialogButton[] = [
      ...(elsewhere ? [] : [{ label: t(busy ? 'follow_starting' : 'follow_start'), style: 'info' } as const]),
      { label: t(elsewhere ? 'close' : 'cancel'), style: 'flat' }
    ]
    return (
      <DialogFrame
        type="primary"
        icon={faMobileScreenButton}
        title={t('follow_title')}
        buttons={buttons}
        onButton={(index) => {
          if (index === buttons.length - 1) close()
          else if (!busy) void apply(names)
        }}
        onDismiss={close}
      >
        <div className="follow-start">
          <p>{t('follow_intro')}</p>
          {elsewhere ? <p>{t('follow_other_account')}</p> : <NamesChoice value={names} disabled={busy} onChange={setNames} />}
        </div>
      </DialogFrame>
    )
  }

  const link = followLink(share.code)
  return (
    <DialogFrame
      type="primary"
      icon={faQrcode}
      wide
      title={t('follow_title')}
      buttons={[
        { label: t('follow_stop'), style: 'flat' },
        { label: t('close'), style: 'info' }
      ]}
      onButton={(index) => (index === 0 ? void stop() : close())}
      onDismiss={close}
    >
      <div className="follow-share">
        <QrCode value={link} label={t('follow_qr_label')} />
        <div className="follow-share-body">
          <ol className="follow-steps">
            {['follow_step_scan', 'follow_step_team', 'follow_step_live'].map((key) => (
              <li key={key}>{t(key)}</li>
            ))}
          </ol>
          <div className="follow-share-actions">
            <button type="button" className="btn" onClick={() => void window.pm.openPrintPreview(state.id, 'follow')}>
              {t('follow_print')}
            </button>
            <button type="button" className="btn outline-secondary" onClick={() => void copy(link)}>
              {t('share_copy')}
            </button>
          </div>
          <NamesChoice value={share.names} disabled={busy} onChange={(next) => next !== share.names && void apply(next)} />
        </div>
      </div>
    </DialogFrame>
  )
}
