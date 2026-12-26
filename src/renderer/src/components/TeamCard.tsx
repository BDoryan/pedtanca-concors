import { faTrashCan } from '@fortawesome/free-solid-svg-icons'
import { entersPlayers, hasWithdrawn, isEditable, type ContestState } from '@engine/index'
import { t } from '@shared/i18n'
import { upsertContest } from '../lib/contests'
import { useDialogs } from '../lib/dialogs'
import type { Participant } from '../lib/groups'
import { Icon, Num } from './ui'

interface TeamCardProps {
  state: ContestState
  participant: Participant
  selected?: boolean
  onSelect?: () => void
}

/**
 * Une ligne de la liste des participants : une équipe et ses joueurs, ou un joueur et son équipe.
 * La corbeille retire un inscrit, tant que les inscriptions sont ouvertes : jamais un seul joueur d'une équipe formée.
 */
export function TeamCard({ state, participant, selected = false, onSelect }: TeamCardProps) {
  const dialogs = useDialogs()
  const { entry, number, name: title, detail } = participant
  // Mêlée : on inscrit des joueurs seuls.
  const single = entersPlayers(state)
  const removable = isEditable(state.status) && entry !== null && (single || !entry.players.includes(title))
  const withdrawn = entry !== null && hasWithdrawn(entry)

  const remove = async () => {
    if (!entry) return
    const confirmed = await dialogs.confirm('danger', t('delete_are_you_sure_title'), [
      single ? t('scrum_delete_player', { name: title }) : t('team_delete_are_you_sure_message')
    ])
    if (!confirmed) return
    const file = dialogs.check(await window.pm.dispatch(state.id, { type: 'removeTeam', teamId: entry.id }))
    if (file) upsertContest(file)
  }

  return (
    <div
      className={`team-row${withdrawn ? ' withdrawn' : ''}${onSelect ? ' selectable' : ''}${selected ? ' selected' : ''}`}
      role={onSelect ? 'button' : undefined}
      tabIndex={onSelect ? 0 : undefined}
      aria-pressed={onSelect ? selected : undefined}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (onSelect && (event.key === 'Enter' || event.key === ' ') && event.target === event.currentTarget) {
          event.preventDefault()
          onSelect()
        }
      }}
    >
      <Num value={number} size={36} />
      <div className="team-row-body">
        <div className="name">
          {title}
          {withdrawn && <span className="badge neutral">{t('team_withdrawn')}</span>}
        </div>
        {detail && <div className="players">{detail}</div>}
      </div>
      {removable && (
        <button
          type="button"
          className="icon-btn delete"
          title={t('delete')}
          aria-label={`${t('delete')} ${title}`}
          onClick={(event) => {
            event.stopPropagation()
            void remove()
          }}
        >
          <Icon icon={faTrashCan} />
        </button>
      )}
    </div>
  )
}
