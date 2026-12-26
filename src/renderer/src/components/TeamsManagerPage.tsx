import { useEffect, useMemo, useRef, useState } from 'react'
import {
  faCircleCheck,
  faCircleInfo,
  faFlagCheckered,
  faHandPointer,
  faMagnifyingGlass,
  faUserPlus
} from '@fortawesome/free-solid-svg-icons'
import {
  canFinish,
  isRoundComplete,
  entersPlayers,
  entriesOf,
  findEntry,
  entrySize,
  isEditable,
  LABELS,
  hasPools,
  minimumEntries,
  partiesInProgress,
  playerCount,
  isRotating,
  replay,
  type ContestState
} from '@engine/index'
import { t } from '@shared/i18n'
import { upsertContest } from '../lib/contests'
import { useDialogs } from '../lib/dialogs'
import { entriesLabel, formationLabel, partySettingsLabel, scrumTeamsLabel, turnLabel } from '../lib/format'
import { participants, type Group, type Participant } from '../lib/groups'
import { GroupSwitch } from './GroupSwitch'
import { LateTeamButton } from './LateTeam'
import { PartyCard } from './PartyCard'
import { TerrainsStat } from './Terrains'
import { NextRoundPanel, useRoundActions } from './RoundActions'
import { RankingTable } from './RankingTable'
import { TeamCard } from './TeamCard'
import { RoundTeamDetails, TeamDetails } from './TeamDetails'
import { Icon, StatusBadge } from './ui'

/** Recherche sur le nom d'un joueur ou le numéro d'équipe. */
function matches(search: string, number: number, names: string): boolean {
  const query = search.trim().toLowerCase()
  if (query.length === 0) return true
  if (/^\d+$/.test(query) && Number(query) === number) return true
  return names.toLowerCase().includes(query)
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="stat">
      <span className="stat-value">{value}</span>
      <span className="stat-label">{label}</span>
    </div>
  )
}

interface TeamsManagerPageProps {
  state: ContestState
  /** Liste par équipe ou par joueur. */
  group: Group
  onGroup: (group: Group) => void
}

/**
 * Participants (TeamsManagerPage).
 * En haut : le concours et ses chiffres. À gauche : les équipes ou les joueurs, avec la recherche.
 * À droite, selon l'avancement : l'inscription des équipes, les parties en cours, la partie d'une équipe
 * choisie dans la liste, ou le classement final.
 */
export function TeamsManagerPage({ state, group, onGroup }: TeamsManagerPageProps) {
  const dialogs = useDialogs()
  const editable = isEditable(state.status)
  // Mêlée : on inscrit des joueurs seuls, un par un ; si elle est tournante, on les suit jusqu'à la fin.
  const single = entersPlayers(state)
  const size = entrySize(state)
  const lastRound = state.rounds.at(-1)

  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [players, setPlayers] = useState<string[]>(['', '', ''])
  const [selectedTeam, setSelectedTeam] = useState<number | null>(null)
  /** Ligne cliquée : dans la liste des joueurs, les partenaires ne sont pas marqués avec elle. */
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  /** Mêlée tournante : équipe du tour choisie dans la liste par équipe. */
  const [selectedRoundTeam, setSelectedRoundTeam] = useState<number | null>(null)
  /** Mêlée : dernier joueur inscrit, confirmé sous le champ sans fenêtre à fermer. */
  const [lastPlayer, setLastPlayer] = useState<string | null>(null)
  const firstField = useRef<HTMLInputElement>(null)

  // Recherche différée de 250 ms, comme dans l'ancienne version.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput), 250)
    return () => clearTimeout(timer)
  }, [searchInput])

  // Une équipe retirée (suppression, annulation) ne reste pas sélectionnée.
  useEffect(() => {
    if (selectedTeam !== null && !entriesOf(state).some((entry) => entry.id === selectedTeam)) setSelectedTeam(null)
  }, [state, selectedTeam])

  const rows = useMemo(
    () => participants(state, group).filter((row) => matches(search, row.number, group === 'teams' ? row.detail : row.name)),
    [state, search, group]
  )
  const isSelected = (row: Participant) =>
    row.entry ? row.entry.id === selectedTeam && (group === 'teams' || row.key === selectedKey) : row.roundTeam?.id === selectedRoundTeam
  const select = (row: Participant) => {
    const opened = isSelected(row)
    setSelectedTeam(opened ? null : (row.entry?.id ?? null))
    setSelectedRoundTeam(opened ? null : (row.roundTeam?.id ?? null))
    setSelectedKey(row.key)
  }
  const emptyList = () => {
    if (group === 'players') return search.trim() ? 'scrum_no_player_found' : 'scrum_no_player_yet'
    if (single && editable) return 'group_teams_not_drawn'
    return search.trim() ? 'no_team_found' : 'no_team_yet'
  }
  const inProgress = partiesInProgress(state)
  const selected = selectedTeam !== null ? findEntry(state, selectedTeam) : undefined
  // L'équipe d'un ancien tour n'est plus dans la liste : sa fiche se ferme au tirage suivant.
  const roundTeam =
    selectedRoundTeam === null ? undefined : participants(state, 'teams').find((row) => row.roundTeam?.id === selectedRoundTeam)?.roundTeam
  const partyNumber = (partyId: string) => (lastRound?.parties.findIndex((party) => party.id === partyId) ?? 0) + 1
  const done = lastRound ? lastRound.parties.filter((party) => party.winner !== null).length : 0

  const addTeam = async () => {
    const entered = players.slice(0, size)
    if (entered.every((name) => name.trim().length === 0)) {
      if (!single) void dialogs.message('danger', t('contest_add_team_error'), [t('complete_form')])
      firstField.current?.focus()
      return
    }
    const result = await window.pm.dispatch(state.id, { type: 'addTeam', players: entered })
    const file = dialogs.check(result, t(single ? 'scrum_add_player_error' : 'contest_add_team_error'))
    if (!file) return
    upsertContest(file)
    const id = replay(file).teams.at(-1)?.id ?? state.nextTeamId
    setPlayers(['', '', ''])
    if (single) {
      setLastPlayer(entered[0]?.trim() ?? null)
      firstField.current?.focus()
      return
    }
    await dialogs.message('success', t('contest_add_team_success_title'), [
      t('contest_add_team_success_message', {
        players: entered.filter((name) => name.trim()).map((name) => name.trim()).join(', '),
        id
      })
    ])
    firstField.current?.focus()
  }

  const { finish } = useRoundActions(state)
  const remaining = inProgress.length

  const minimum = minimumEntries(state.configuration)
  const missing = Math.max(0, minimum - state.teams.length)
  const startHint = () => {
    if (missing > 0) return t(single ? 'scrum_hint_missing' : 'start_hint_missing', { count: missing, minimum })
    return single ? t('scrum_hint_ready', { teams: scrumTeamsLabel(state) }) : t('start_hint_ready')
  }
  /** Le nom confirmé disparaît si l'inscription est annulée ou supprimée. */
  const confirmed = single && lastPlayer !== null && state.teams.some((team) => team.players[0] === lastPlayer)

  return (
    <div className="teams-manager">
      <header className="contest-header">
        <div className="contest-heading">
          <h1 className="contest-title" title={state.name}>
            {state.name}
          </h1>
          <div className="contest-meta">
            <StatusBadge status={state.status} />
            <span>
              {t(LABELS.discipline[state.configuration.discipline][0])} ·{' '}
              {formationLabel(state.configuration)}
              {hasPools(state.configuration) && ` · ${t('pools_title')}`}
              {(state.configuration.points ?? state.configuration.minutes) !== undefined && ` · ${partySettingsLabel(state.configuration)}`}
            </span>
          </div>
        </div>
        <div className="stats">
          {!single && <Stat value={state.teams.length} label={t('stat_teams')} />}
          <Stat value={playerCount(state)} label={t('stat_players')} />
          <Stat value={inProgress.length} label={t('stat_parties')} />
          <TerrainsStat state={state} />
        </div>
      </header>

      <div className="teams-layout">
        <section className="teams-panel" aria-label={t('view_participants')}>
          <div className="panel-head">
            <GroupSwitch value={group} onChange={onGroup} />
            <label className="search-field">
              <Icon icon={faMagnifyingGlass} />
              <input
                type="search"
                placeholder={t(single && editable ? 'scrum_search' : 'contest_container_search_field_prompt_text')}
                aria-label={t(single && editable ? 'scrum_search' : 'contest_container_search_field_prompt_text')}
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
              />
            </label>
            {state.status === 'START' && !hasPools(state.configuration) && <LateTeamButton state={state} />}
          </div>
          <div className="team-list scroll">
            {rows.map((row) => (
              <TeamCard
                key={row.key}
                state={state}
                participant={row}
                selected={isSelected(row)}
                onSelect={editable ? undefined : () => select(row)}
              />
            ))}
            {rows.length === 0 && <p className="empty-state">{t(emptyList())}</p>}
          </div>
        </section>

        <section className="main-panel scroll">
          {editable ? (
            <div className="panel-section narrow">
              <div className="section-head">
                <div>
                  <h2>{t(single ? 'scrum_add_player_title' : 'add_team_title')}</h2>
                  <p className="section-subtitle">
                    {single
                      ? t(isRotating(state.configuration) ? 'scrum_rotating_subtitle' : 'scrum_add_player_subtitle')
                      : t('add_team_formation', { formation: formationLabel(state.configuration), count: size })}
                  </p>
                </div>
              </div>
              <form
                className="register-form"
                onSubmit={(event) => {
                  event.preventDefault()
                  void addTeam()
                }}
              >
                {Array.from({ length: size }, (_, index) => (
                  <div key={index} className="field">
                    <label className="form-label" htmlFor={`player-${index}`}>
                      {single ? t('scrum_player_name') : t('player_number', { number: index + 1 })}
                    </label>
                    <input
                      id={`player-${index}`}
                      ref={index === 0 ? firstField : undefined}
                      className="form-control lg"
                      maxLength={100}
                      autoComplete="off"
                      value={players[index] ?? ''}
                      onChange={(event) =>
                        setPlayers((current) => current.map((value, i) => (i === index ? event.target.value : value)))
                      }
                    />
                  </div>
                ))}
                <div className="register-actions">
                  <button type="submit" className="btn lg">
                    <Icon icon={faUserPlus} />
                    {t(single ? 'scrum_add_player' : 'contest_add_team')}
                  </button>
                  <span className="text-muted">{t('add_team_hint')}</span>
                </div>
                {single && (
                  <p className="register-done" role="status">
                    {confirmed && (
                      <>
                        <Icon icon={faCircleCheck} />
                        <span>
                          {t('scrum_registered')} <strong>{lastPlayer}</strong> · {entriesLabel(state)}
                        </span>
                      </>
                    )}
                  </p>
                )}
              </form>

              <p className="note">
                <Icon icon={faCircleInfo} />
                {startHint()}
              </p>
            </div>
          ) : (
            <div className="panel-section">
              {selected ? (
                <TeamDetails state={state} team={selected} partyNumber={partyNumber} onClose={() => setSelectedTeam(null)} />
              ) : roundTeam ? (
                <RoundTeamDetails
                  state={state}
                  team={roundTeam}
                  partyNumber={partyNumber}
                  onClose={() => setSelectedRoundTeam(null)}
                  onPlayer={(row) => {
                    // La liste suit : elle passe aux joueurs, avec celui-ci marqué.
                    onGroup('players')
                    setSelectedRoundTeam(null)
                    setSelectedTeam(row.entry?.id ?? null)
                    setSelectedKey(row.key)
                  }}
                />
              ) : state.status === 'START' ? (
                <>
                  <div className="section-head">
                    <h2>{t('stat_parties')}</h2>
                    {lastRound && (
                      <span className="text-muted">
                        {turnLabel(state, lastRound.number)} ·{' '}
                        {t('round_progress', { done, total: lastRound.parties.length })}
                      </span>
                    )}
                  </div>
                  {isRoundComplete(state) ? (
                    <NextRoundPanel state={state} />
                  ) : inProgress.length > 0 ? (
                    <>
                      <p className="note">
                        <Icon icon={faHandPointer} />
                        {t('click_winner_hint')}
                      </p>
                      <div className="party-list">
                        {inProgress.map((party) => (
                          <PartyCard key={party.id} state={state} party={party} number={partyNumber(party.id)} showPlayers inline />
                        ))}
                      </div>
                    </>
                  ) : (
                    <p className="empty-state">{t('no_parties_in_progress')}</p>
                  )}
                </>
              ) : (
                <>
                  <div className="section-head">
                    <h2>{t('final_ranking')}</h2>
                  </div>
                  <RankingTable state={state} group={group} />
                </>
              )}

              {!selected && !roundTeam && state.status === 'START' && !isRoundComplete(state) && (
                <div className="aside-action">
                  <div>
                    <h3>{t('finish_title')}</h3>
                    <p className="text-muted">
                      {canFinish(state) ? t('finish_hint') : t('finish_blocked', { count: remaining })}
                    </p>
                  </div>
                  <button type="button" className="btn outline-danger" disabled={!canFinish(state)} onClick={() => void finish()}>
                    <Icon icon={faFlagCheckered} />
                    {t('stop_contest')}
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
