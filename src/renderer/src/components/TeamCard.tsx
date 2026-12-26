import { faTrashCan } from '@fortawesome/free-solid-svg-icons'
import { hasWithdrawn, isEditable, registersPlayers, type ContestState, type Team } from '@engine/index'
import { t } from '@shared/i18n'
import { upsertContest } from '../lib/contests'
import { useDialogs } from '../lib/dialogs'
import { Icon, Num } from './ui'

interface TeamCardProps {
  state: ContestState
  team: Team
  selected?: boolean
  onSelect?: () => void
}

/** Une ligne de la liste des équipes : numéro, joueurs, et la corbeille tant que les inscriptions sont ouvertes. */
export function TeamCard({ state, team, selected = false, onSelect }: TeamCardProps) {
  const dialogs = useDialogs()
  const editable = isEditable(state.status)
  // Mêlée pas encore tirée : la ligne est un joueur, avec son numéro d'inscription.
  const single = registersPlayers(state)
  const title = single ? team.players.join(', ') : t('team', { id: team.id })

  const remove = async () => {
    const confirmed = await dialogs.confirm('danger', t('delete_are_you_sure_title'), [
      single ? t('scrum_delete_player', { name: title }) : t('team_delete_are_you_sure_message')
    ])
    if (!confirmed) return
    const file = dialogs.check(await window.pm.dispatch(state.id, { type: 'removeTeam', teamId: team.id }))
    if (file) upsertContest(file)
  }

  return (
    <div
      className={`team-row${hasWithdrawn(team) ? ' withdrawn' : ''}${onSelect ? ' selectable' : ''}${selected ? ' selected' : ''}`}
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
      <Num value={team.id} size={36} />
      <div className="team-row-body">
        <div className="name">
          {title}
          {hasWithdrawn(team) && <span className="badge neutral">{t('team_withdrawn')}</span>}
        </div>
        {!single && <div className="players">{team.players.join(', ')}</div>}
      </div>
      {editable && (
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
