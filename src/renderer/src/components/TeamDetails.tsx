import { faArrowLeft, faHandPointer, faPen, faPersonWalkingArrowRight, faTrophy } from '@fortawesome/free-solid-svg-icons'
import {
  currentPartyOf,
  hasWithdrawn,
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
import { formatDifference, playersOf } from '../lib/format'
import { PartyCard, PartyTime, TerrainBadge, useCorrection } from './PartyCard'
import { Icon, Num } from './ui'

function Figure({ value, label }: { value: string | number; label: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}

/** Un tour vu par l'équipe : gagné ou perdu, combien, et contre qui. Un clic corrige le résultat. */
function ResultRow({ state, result }: { state: ContestState; result: TeamResult }) {
  const correct = useCorrection(state)
  const { party, opponent } = result
  const content = (
    <>
      <span className="result-where">
        <span className="result-round">
          {party
            ? t('party_of_round', { round: result.round, number: result.number ?? 0 })
            : t('turn', { round: result.round })}
        </span>
        {party && (
          <span className="result-meta">
            <TerrainBadge party={party} />
            <PartyTime party={party} />
          </span>
        )}
      </span>
      <span className={`result-score ${result.won ? 'won' : 'lost'}`}>
        <span className="result-outcome">
          {result.won && <Icon icon={faTrophy} />}
          {t(result.won ? 'result_won' : 'result_lost')}
        </span>
        <span className="result-points">{t('result_points', { points: result.points, opponent: result.opponentPoints })}</span>
      </span>
      {opponent === undefined ? (
        <span className="result-opponent">{t(result.kind === 'bye' ? 'result_bye' : 'result_missed')}</span>
      ) : (
        <span className="result-opponent">
          <span className="result-versus">{t('versus')}</span>
          <span className="result-opponent-name">{t('team', { id: opponent })}</span>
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
 * Fiche d'une équipe choisie dans la liste : qui elle est et où elle en est au classement,
 * sa partie en cours, puis tous ses résultats.
 */
export function TeamDetails({ state, team, partyNumber, onClose }: TeamDetailsProps) {
  const dialogs = useDialogs()
  const rank = teamRanking(state).find((entry) => entry.team.id === team.id)
  const party = currentPartyOf(state, team.id)
  const results = teamResults(state, team.id)
  const withdrawn = hasWithdrawn(team)
  const running = state.status === 'START'

  const withdraw = async () => {
    const opponent = party ? (party.teamA === team.id ? party.teamB : party.teamA) : null
    const confirmed = await dialogs.confirm('danger', t('withdraw_title', { id: team.id }), [
      ...(opponent === null ? [] : [t('withdraw_opponent', { id: opponent })]),
      t('withdraw_message', { id: team.id })
    ])
    if (!confirmed) return
    const file = dialogs.check(await window.pm.dispatch(state.id, { type: 'withdrawTeam', teamId: team.id }))
    if (file) upsertContest(file)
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
              {t('team', { id: team.id })}
              {withdrawn && <span className="badge neutral">{t('team_withdrawn')}</span>}
            </h2>
            <p>{team.players.join(', ')}</p>
          </div>
          {running && !withdrawn && (
            <button
              type="button"
              className="btn outline-secondary sm"
              title={t('withdraw_hint')}
              onClick={() => void withdraw()}
            >
              <Icon icon={faPersonWalkingArrowRight} />
              {t('withdraw_button')}
            </button>
          )}
        </header>
        {rank && (
          <dl className="team-figures">
            <Figure value={rank.position === 1 ? t('rank_first') : t('rank_other', { rank: rank.position })} label={t('figure_rank')} />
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
            <p className="team-idle">{t(withdrawn ? 'team_withdrawn_hint' : 'team_no_party')}</p>
          )}
        </section>
      )}

      {results.length > 0 && (
        <section className="team-block">
          <h3>{t('team_played_parties')}</h3>
          <ul className="result-list">
            {results.map((result) => (
              <ResultRow key={result.party?.id ?? `${result.kind}-${result.round}`} state={state} result={result} />
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
