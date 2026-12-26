import { useState } from 'react'
import { faDisplay, faHandshake, faListOl, faPrint } from '@fortawesome/free-solid-svg-icons'
import type { PrintKind, PublicKind } from '@shared/api'
import { t } from '@shared/i18n'
import { DialogFrame } from '../lib/dialogs'
import type { Group } from '../lib/groups'

const GROUPS: readonly Group[] = ['teams', 'players']

/** « Par équipe | Par joueur » : le même choix dans la liste, pour l'écran public et pour l'impression. */
export function GroupSwitch({ value, onChange }: { value: Group; onChange: (group: Group) => void }) {
  return (
    <div className="group-switch" role="group" aria-label={t('group_label')}>
      {GROUPS.map((group) => (
        <button key={group} type="button" aria-pressed={group === value} onClick={() => onChange(group)}>
          {t(group === 'teams' ? 'group_teams' : 'group_players')}
        </button>
      ))}
    </div>
  )
}

/** Ce qui s'ouvre, dans l'ordre des tuiles : les parties en cours, puis le classement. */
const PUBLIC_KINDS: Record<Group, readonly PublicKind[]> = {
  teams: ['parties', 'ranking'],
  players: ['parties-players', 'ranking-players']
}
const PRINT_KINDS: Record<Group, readonly PrintKind[]> = {
  teams: ['confrontations', 'ranking-teams'],
  players: ['confrontations-players', 'ranking-players']
}

interface DisplayDialogProps {
  target: 'public' | 'print'
  initial: Group
  close: () => void
  onPublic: (kind: PublicKind) => void
  onPrint: (kind: PrintKind) => void
}

/** Écran public ou impression : par équipe ou par joueur, puis les parties ou le classement. */
export function DisplayDialog({ target, initial, close, onPublic, onPrint }: DisplayDialogProps) {
  const [group, setGroup] = useState(initial)
  const isPublic = target === 'public'
  return (
    <DialogFrame
      type="primary"
      icon={isPublic ? faDisplay : faPrint}
      title={t(isPublic ? 'public_screens' : 'print_dialog_title')}
      messages={[t(isPublic ? 'public_screen_message' : 'print_dialog_message')]}
      buttons={[
        {
          label: t('display_parties'),
          caption: t(group === 'teams' ? 'display_parties_teams' : 'display_parties_players'),
          icon: faHandshake,
          style: 'choice'
        },
        {
          label: t('display_ranking'),
          caption: t(isPublic ? 'public_choice_ranking_caption' : 'print_ranking_caption'),
          icon: faListOl,
          style: 'choice'
        },
        { label: t('cancel'), style: 'flat' }
      ]}
      onDismiss={close}
      onButton={(index) => {
        close()
        const publicKind = PUBLIC_KINDS[group][index]
        const printKind = PRINT_KINDS[group][index]
        if (isPublic && publicKind) onPublic(publicKind)
        if (!isPublic && printKind) onPrint(printKind)
      }}
    >
      <GroupSwitch value={group} onChange={setGroup} />
    </DialogFrame>
  )
}
