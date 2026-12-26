import { faFacebookF, faWhatsapp } from '@fortawesome/free-brands-svg-icons'
import { faEnvelope, faHeart, faLink } from '@fortawesome/free-solid-svg-icons'
import { t } from '@shared/i18n'
import { SHARED_PAGE, type LinkTarget } from '@shared/links'
import { DialogFrame, type DialogButton, type useDialogs } from './dialogs'

const SHARES: { button: DialogButton; link?: LinkTarget }[] = [
  { button: { label: t('share_facebook'), style: 'choice', icon: faFacebookF }, link: 'shareFacebook' },
  { button: { label: t('share_whatsapp'), style: 'choice', icon: faWhatsapp }, link: 'shareWhatsapp' },
  { button: { label: t('share_email'), style: 'choice', icon: faEnvelope }, link: 'shareEmail' },
  { button: { label: t('share_copy'), style: 'choice', icon: faLink } }
]

/** Sur téléphone et tablette, le partage du système propose toutes les applications installées. */
const systemShare = (): boolean => typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches

/** Parler de Concors autour de soi. `closeLabel` : « Pas maintenant » dans un rappel, « Fermer » dans les Paramètres. */
export function openShare(dialogs: ReturnType<typeof useDialogs>, closeLabel: string, onShared?: () => void): void {
  const system = systemShare()
  const buttons: DialogButton[] = system ? [{ label: t('share_action'), style: 'info' }] : SHARES.map(({ button }) => button)

  const share = async (index: number) => {
    if (system) {
      // Partage refermé sans choisir : on pourra le proposer une autre fois.
      await navigator.share({ title: t('app_name'), text: t('share_text'), url: SHARED_PAGE }).then(onShared, () => undefined)
      return
    }
    const link = SHARES[index]?.link
    if (link) await window.pm.openLink(link)
    else {
      const copied = await navigator.clipboard.writeText(SHARED_PAGE).then(() => true, () => false)
      void dialogs.message(copied ? 'success' : 'primary', t(copied ? 'share_copied' : 'share_copy_manual'), [SHARED_PAGE])
    }
    onShared?.()
  }

  dialogs.open((close) => (
    <DialogFrame
      type="primary"
      icon={faHeart}
      wide={!system}
      title={t('reminder_share_title')}
      messages={[t('reminder_share_message')]}
      buttons={[...buttons, { label: closeLabel, style: 'flat' }]}
      onButton={(index) => {
        close()
        if (index < buttons.length) void share(index)
      }}
      onDismiss={close}
    />
  ))
}
