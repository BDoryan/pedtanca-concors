import { faArrowLeft, faHandPointer, faPen, faPersonWalkingArrowRight, faTrophy } from '@fortawesome/free-solid-svg-icons'
import {
  currentPartyOf,
  entersPlayers,
  findTeam,
  hasPools,
  hasWithdrawn,
  poolOf,
  pointsDifference,
  teamRanking,
  teamResults,
  type ContestState,
  type Team,
  type TeamResult
} from '@engine/index'
import { t } from '@shared/i18n'
import { upsertContest } from '../lib/contests'
import { useDialogs } from '../lib/dialogs'
import { awardedScore, entryLabel, formatDifference, partyPlace, playersOf, teamLabel, turnLabel } from '../lib/format'
import { participants, type Participant } from '../lib/groups'
import { PartyCard, PartyMeta, useCorrection } from './PartyCard'
import { poolIdleText } from './Pools'
import { TeamCard } from './TeamCard'
import { Icon, Num } from './ui'

function Figure({ value, label }: { value: string | number; label: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}

/** Partenaires d'un joueur de mêlée tournante dans une équipe ; vide pour une équipe qui dure. */
function partnersOf(state: ContestState, entry: Team, teamId: number | undefined): string {
  if (!entersPlayers(state) || teamId === undefined) return ''
  return (findTeam(state, teamId)?.players ?? []).filter((player) => !entry.players.includes(player)).join(', ')
}

/** Un tour vu par l'équipe : gagné ou perdu, combien, et contre qui. Un clic corrige le résultat. */
function ResultRow({ state, entry, result }: { state: ContestState; entry: Team; result: TeamResult }) {
  const correct = useCorrection(state)
  const { party, opponent } = result
  const partners = partnersOf(state, entry, result.team)
  const content = (
    <>
      <span className="result-where">
        <span className="result-round">
          {party
            ? hasPools(state.configuration)
              ? party.bracket
                ? partyPlace(state, party)
                : turnLabel(state, result.round)
              : t('party_of_round', { round: result.round, number: result.number ?? 0 })
            : turnLabel(state, result.round)}
        </span>
        {party && <PartyMeta state={state} party={party} />}
      </span>
      <span className={`result-score ${result.won ? 'won' : 'lost'}`}>
        <span className="result-outcome">
          {result.won && <Icon icon={faTrophy} />}
          {t(result.won ? 'result_won' : 'result_lost')}
        </span>
        <span className="result-points">{t('result_points', { points: result.points, opponent: result.opponentPoints })}</span>
      </span>
      {opponent === undefined ? (
        <span className="result-opponent">
          {t(result.kind === 'bye' ? 'result_bye' : 'result_missed')}
          {partners && <span className="result-opponent-players">{t('scrum_with', { players: partners })}</span>}
        </span>
      ) : (
        <span className="result-opponent">
          {partners && <span className="result-partners">{t('scrum_with', { players: partners })}</span>}
          <span className="result-versus">{t('versus')}</span>
          <span className="result-opponent-name">{teamLabel(state, opponent)}</span>
          <span className="result-opponent-players">{playersOf(state, opponent)}</span>
        </span>
      )}
      {party && (
        <span className="result-edit">
          <Icon icon={faPen} />
        </span>
      )}
    </>
  )
  if (!party) return <li className="result-row">{content}</li>
  return (
    <li>
      <button
        type="button"
        className="result-row"
        title={t('score_correct')}
        aria-label={`${t('score_correct_label', { number: result.number ?? 0, round: result.round })} : ${t(result.won ? 'result_won' : 'result_lost')} ${t('result_points', { points: result.points, opponent: result.opponentPoints })}`}
        onClick={() => correct(party)}
      >
        {content}
      </button>
    </li>
  )
}

interface TeamDetailsProps {
  state: ContestState
  team: Team
  partyNumber: (partyId: string) => number
  onClose: () => void
}

/**
 * Fiche d'une équipe (ou d'un joueur de mêlée tournante) choisie dans la liste : qui elle est et où elle en est au classement,
 * sa partie en cours, puis tous ses résultats.
 */
export function TeamDetails({ state, team, partyNumber, onClose }: TeamDetailsProps) {
  const dialogs = useDialogs()
  const rank = teamRanking(state).find((entry) => entry.team.id === team.id)
  const party = currentPartyOf(state, team.id)
  const results = teamResults(state, team.id)
  const withdrawn = hasWithdrawn(team)
  const running = state.status === 'START'
  const pools = hasPools(state.configuration)
  const pool = poolOf(state, team.id)
  const single = entersPlayers(state)
  const name = entryLabel(state, team)
  const currentTeam = party && [party.teamA, party.teamB].find((id) => findTeam(state, id)?.players.includes(team.players[0] ?? ''))

  const send = async () => {
    const file = dialogs.check(await window.pm.dispatch(state.id, { type: 'withdrawTeam', teamId: team.id }))
    if (file) upsertContest(file)
  }

  const withdraw = async () => {
    if (single) {
      const confirmed = await dialogs.confirm('danger', t('scrum_withdraw_title', { name }), [
        ...(party ? [t('scrum_withdraw_party')] : []),
        t('scrum_withdraw_message')
      ])
      if (confirmed) await send()
      return
    }
    const opponent = party ? (party.teamA === team.id ? party.teamB : party.teamA) : null
    const confirmed = await dialogs.confirm('danger', t('withdraw_title', { id: team.id }), [
      ...(opponent === null ? [] : [t('withdraw_opponent', { id: opponent, ...awardedScore(state) })]),
      t(pools ? 'pools_withdraw_message' : 'withdraw_message', { id: team.id, ...awardedScore(state) })
    ])
    if (confirmed) await send()
  }

  return (
    <>
      <button type="button" className="back-link" onClick={onClose}>
        <Icon icon={faArrowLeft} />
        {t(running ? 'show_all_parties' : 'show_final_ranking')}
      </button>

      <section className="team-sheet card" aria-labelledby="team-sheet-title">
        <header className="team-sheet-head">
          <Num value={team.id} size={56} />
          <div className="team-sheet-identity">
            <h2 id="team-sheet-title">
              {name}
              {withdrawn && <span className="badge neutral">{t('team_withdrawn')}</span>}
            </h2>
            {!single && (
              <p>
                {team.players.join(', ')}
                {pool !== null && ` · ${t('pool', { number: pool })}`}
              </p>
            )}
            {single && currentTeam !== undefined && (
              <p>{t('scrum_current_team', { team: teamLabel(state, currentTeam), players: partnersOf(state, team, currentTeam) })}</p>
            )}
          </div>
          {running && !withdrawn && (
            <button
              type="button"
              className="btn outline-secondary sm"
              title={t(single ? 'scrum_withdraw_hint' : 'withdraw_hint')}
              onClick={() => void withdraw()}
            >
              <Icon icon={faPersonWalkingArrowRight} />
              {t(single ? 'scrum_withdraw_button' : 'withdraw_button')}
            </button>
          )}
        </header>
        {rank && (
          <dl className="team-figures">
            <Figure value={rank.position === 1 ? t(single ? 'scrum_rank_first' : 'rank_first') : t('rank_other', { rank: rank.position })} label={t('figure_rank')} />
            <Figure value={rank.stats.wins} label={t('figure_wins')} />
            <Figure value={rank.stats.losses} label={t('figure_losses')} />
            <Figure value={formatDifference(pointsDifference(rank.stats))} label={t('figure_difference')} />
          </dl>
        )}
      </section>

      {running && (
        <section className="team-block">
          <h3>{t('team_current_party')}</h3>
          {party ? (
            <>
              <PartyCard state={state} party={party} number={partyNumber(party.id)} showPlayers inline />
              <p className="note">
                <Icon icon={faHandPointer} />
                {t('click_winner_hint')}
              </p>
            </>
          ) : (
            <p className="team-idle">{pools && !withdrawn ? poolIdleText(state, team.id) : t(single ? (withdrawn ? 'scrum_withdrawn_hint' : 'scrum_no_party') : withdrawn ? 'team_withdrawn_hint' : 'team_no_party')}</p>
          )}
        </section>
      )}

      {results.length > 0 && (
        <section className="team-block">
          <h3>{t('team_played_parties')}</h3>
          <ul className="result-list">
            {results.map((result) => (
              <ResultRow key={result.party?.id ?? `${result.kind}-${result.round}`} state={state} entry={team} result={result} />
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

interface RoundTeamDetailsProps extends TeamDetailsProps {
  /** Ouvre la fiche d'un joueur de l'équipe. */
  onPlayer: (row: Participant) => void
}

/** Fiche d'une équipe de mêlée tournante, qui ne dure qu'un tour : sa partie, puis ses joueurs, chacun avec sa fiche. */
export function RoundTeamDetails({ state, team, partyNumber, onClose, onPlayer }: RoundTeamDetailsProps) {
  const running = state.status === 'START'
  const round = state.rounds.at(-1)
  const party = round?.parties.find((entry) => entry.teamA === team.id || entry.teamB === team.id)
  const players = participants(state, 'players').filter((row) => team.players.includes(row.name))
  return (
    <>
      <button type="button" className="back-link" onClick={onClose}>
        <Icon icon={faArrowLeft} />
        {t(running ? 'show_all_parties' : 'show_final_ranking')}
      </button>

      <section className="team-sheet card" aria-labelledby="team-sheet-title">
        <header className="team-sheet-head">
          <Num value={team.number ?? team.id} size={56} />
          <div className="team-sheet-identity">
            <h2 id="team-sheet-title">{teamLabel(state, team.id)}</h2>
            {round && <p>{turnLabel(state, round.number)}</p>}
          </div>
        </header>
      </section>

      <section className="team-block">
        <h3>{t('round_team_party')}</h3>
        {party ? (
          <PartyCard state={state} party={party} number={partyNumber(party.id)} showPlayers inline />
        ) : (
          <p className="team-idle">{t('result_bye')}</p>
        )}
        {party && party.winner === null && (
          <p className="note">
            <Icon icon={faHandPointer} />
            {t('click_winner_hint')}
          </p>
        )}
      </section>

      <section className="team-block">
        <h3>{t('round_team_players')}</h3>
        <div className="team-players-list card">
          {players.map((row) => (
            <TeamCard key={row.key} state={state} participant={row} onSelect={() => onPlayer(row)} />
          ))}
        </div>
      </section>
    </>
  )
}
