import { useEffect } from 'react'
import { faFilePdf, faPrint, faXmark } from '@fortawesome/free-solid-svg-icons'
import { findTeam, isRotating, isScrum, isWaitingForTerrain, partiesInProgress, pointsDifference, registersPlayers, type ContestState } from '@engine/index'
import type { PrintKind } from '@shared/api'
import { t } from '@shared/i18n'
import { followLink } from '@shared/following'
import { QrCode } from '../components/QrCode'
import { useCloud } from '../lib/cloud'
import { useContest } from '../lib/contests'
import { useDialogs } from '../lib/dialogs'
import { awardedScore, formatDifference, partyPlace, playersOf, teamLabel, turnLabel } from '../lib/format'
import { playerParties, rankingRows, type Group } from '../lib/groups'
import { Icon } from '../components/ui'

/** En-tête commun des feuilles : nom du concours, puis ce que la feuille contient. */
function SheetHeader({ state, title, details }: { state: ContestState; title: string; details: string }) {
  return (
    <header className="sheet-header">
      <p className="sheet-contest">{state.name}</p>
      <h1>{title}</h1>
      <p className="sheet-details">{details}</p>
    </header>
  )
}

/**
 * Feuille des rencontres à afficher près des terrains : une partie par ligne, numéros d'équipe en grand,
 * joueurs en dessous ; puis un index « équipe → partie » pour que chacun se retrouve vite. À la mêlée,
 * les joueurs ne connaissent pas encore leur équipe : l'index est celui des joueurs, par ordre alphabétique.
 */
function Confrontations({ state }: { state: ContestState }) {
  const round = state.rounds.at(-1)
  const numbers = new Map(round?.parties.map((party, index) => [party.id, index + 1]))
  const parties = partiesInProgress(state)
  const lookup = parties
    .flatMap((party) => [party.teamA, party.teamB].map((team) => ({ team, number: numbers.get(party.id) ?? 0 })))
    .sort((a, b) => a.team - b.team)
  const byPlayer = isScrum(state.configuration)
    ? lookup
        .flatMap(({ team, number }) => (findTeam(state, team)?.players ?? []).map((player) => ({ player, team, number })))
        .sort((a, b) => a.player.localeCompare(b.player, 'fr'))
    : []
  const date = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

  return (
    <>
      <SheetHeader
        state={state}
        title={round ? turnLabel(state, round.number) : t('print_confrontation')}
        details={t('print_confrontations_details', { count: parties.length, date })}
      />
      <ol className="sheet-parties">
        {parties.map((party) => (
          <li key={party.id} className="sheet-party">
            <span className="sheet-party-number">
              {t('party_number', { number: numbers.get(party.id) ?? 0 })}
              {partyPlace(state, party) && <span className="sheet-place">{partyPlace(state, party)}</span>}
              {party.terrain !== null && <strong className="sheet-terrain">{t('terrain', { number: party.terrain })}</strong>}
              {party.terrain === null && isWaitingForTerrain(party) && (
                <span className="sheet-terrain waiting">{t('print_terrain_waiting')}</span>
              )}
            </span>
            <SheetTeam state={state} team={party.teamA} />
            <span className="sheet-versus">{t('versus')}</span>
            <SheetTeam state={state} team={party.teamB} />
          </li>
        ))}
      </ol>
      {round?.number === 1 && state.pools.length > 0 && (
        <section className="sheet-lookup sheet-pools">
          <h2>{t('pools_title')}</h2>
          <ul>
            {state.pools.map((teams, index) => (
              <li key={index}>
                <strong>{t('pool', { number: index + 1 })}</strong> : {teams.map((id) => teamLabel(state, id)).join(', ')}
              </li>
            ))}
          </ul>
          <p>{t('pools_print_note')}</p>
        </section>
      )}
      {round?.bye != null && parties.length > 0 && (
        <p className="sheet-bye">
          <strong>{t('print_bye', { team: teamLabel(state, round.bye), ...awardedScore(state) })}</strong> {playersOf(state, round.bye)}
        </p>
      )}
      {byPlayer.length > 0 && (
        <section className="sheet-lookup players">
          <h2>{t('print_find_player')}</h2>
          <ul>
            {byPlayer.map(({ player, team, number }) => (
              <li key={player}>
                <strong>{player}</strong> → {teamLabel(state, team)}, {t('party_number', { number })}
              </li>
            ))}
          </ul>
        </section>
      )}
      {byPlayer.length === 0 && lookup.length > 0 && (
        <section className="sheet-lookup">
          <h2>{t('print_find_team')}</h2>
          <ul>
            {lookup.map(({ team, number }) => (
              <li key={team}>
                <strong>n°{team}</strong> → {t('party_number', { number })}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

function SheetTeam({ state, team }: { state: ContestState; team: number }) {
  return (
    <span className="sheet-team">
      <span className="sheet-team-id">{teamLabel(state, team)}</span>
      <span className="sheet-team-players">{playersOf(state, team)}</span>
    </span>
  )
}

/** Feuille des rencontres par joueur : chacun cherche son nom, puis lit sa partie, son équipe et ses adversaires. */
function PlayerConfrontations({ state }: { state: ContestState }) {
  const round = state.rounds.at(-1)
  const lines = playerParties(state)
  const date = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  return (
    <>
      <SheetHeader
        state={state}
        title={round ? turnLabel(state, round.number) : t('print_confrontation')}
        details={t('print_players_details', { count: lines.length, date })}
      />
      <table className="sheet-players">
        <thead>
          <tr>
            <th>{t('player_name')}</th>
            <th>{t('print_party')}</th>
            <th>{t('print_team')}</th>
            <th>{t('print_opponents')}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map(({ player, team, partners, opponent, party, number }) => (
            <tr key={player}>
              <td>{player}</td>
              <td>
                <strong>{t('party_number', { number })}</strong>
                {party.terrain !== null && <span>{t('terrain', { number: party.terrain })}</span>}
                {party.terrain === null && isWaitingForTerrain(party) && <span>{t('print_terrain_waiting')}</span>}
                {partyPlace(state, party) && <span>{partyPlace(state, party)}</span>}
              </td>
              <td>
                <strong>{teamLabel(state, team)}</strong>
                {partners.length > 0 && <span>{t('scrum_with', { players: partners.join(', ') })}</span>}
              </td>
              <td>
                <strong>{teamLabel(state, opponent)}</strong>
                <span>{playersOf(state, opponent)}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {round?.bye != null && lines.length > 0 && (
        <p className="sheet-bye">
          <strong>{t('print_bye', { team: teamLabel(state, round.bye), ...awardedScore(state) })}</strong> {playersOf(state, round.bye)}
        </p>
      )}
    </>
  )
}

function Ranking({ state, group }: { state: ContestState; group: Group }) {
  const byPlayers = group === 'players'
  const rows = rankingRows(state, group)
  const details = t(byPlayers ? 'print_ranking_players_details' : 'print_ranking_teams_details', { count: rows.length })
  // Mêlée tournante : le classement par équipe ne porte que sur le dernier tour.
  const round = !byPlayers && isRotating(state.configuration) ? state.rounds.at(-1) : undefined
  return (
    <>
      <SheetHeader
        state={state}
        title={t(byPlayers ? 'print_ranking_per_players' : 'print_ranking_per_teams')}
        details={round ? `${details} · ${turnLabel(state, round.number)}` : details}
      />
      {!byPlayers && registersPlayers(state) && <p>{t('group_teams_not_drawn')}</p>}
      <table className="sheet-ranking">
        <thead>
          <tr>
            <th>#</th>
            <th>{t(byPlayers ? 'player_name' : 'player_names')}</th>
            <th>{t('wins')}</th>
            <th>{t('loses')}</th>
            <th>{t('points')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <td>{row.position}</td>
              <td>
                {row.name}
                {row.detail && ` - ${row.detail}`}
                {row.withdrawn && ` (${t('team_withdrawn')})`}
              </td>
              <td>{row.stats.wins}</td>
              <td>{row.stats.losses}</td>
              <td>{formatDifference(pointsDifference(row.stats))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

const TITLES: Record<PrintKind, string> = {
  confrontations: 'print_confrontation',
  'confrontations-players': 'print_confrontation',
  'ranking-teams': 'print_ranking_per_teams',
  'ranking-players': 'print_ranking_per_players',
  follow: 'follow_title'
}

/** Affiche à poser sur la table de marque ou près des terrains : le QR code en très grand. */
function FollowSheet({ state }: { state: ContestState }) {
  const share = useCloud()?.shares[state.id]
  if (!share) return null
  return (
    <div className="sheet-follow">
      <p className="sheet-contest">{state.name}</p>
      <h1>{t('follow_sheet_title')}</h1>
      <QrCode value={followLink(share.code)} label={t('follow_qr_label')} />
      <ol className="follow-steps">
        {['follow_step_scan', 'follow_step_team', 'follow_step_notify'].map((key) => (
          <li key={key}>{t(key)}</li>
        ))}
      </ol>
      <p className="sheet-details">{t('follow_sheet_free')}</p>
    </div>
  )
}

/** Aperçu avant impression, avec impression directe ou enregistrement en PDF. */
export function PrintPreview({ contestId, kind }: { contestId: string; kind: PrintKind }) {
  const dialogs = useDialogs()
  const { state } = useContest(contestId)
  const title = state ? `${state.name} - ${t(TITLES[kind])}` : ''

  useEffect(() => {
    if (title) document.title = title
  }, [title])

  const savePdf = async () => {
    const path = dialogs.check(await window.pm.printToPdf(title))
    if (path) void dialogs.message('success', t('print_pdf_saved_title'), [t('print_pdf_saved_message', { path })])
  }

  return (
    <div className="print-preview">
      <div className="print-toolbar">
        <button type="button" className="btn" onClick={() => void window.pm.print()}>
          <Icon icon={faPrint} />
          {window.pm.platform === 'web' ? t('print_launch_web') : t('print_launch')}
        </button>
        {/* Version web : l'impression du navigateur propose aussi « Enregistrer en PDF ». */}
        {window.pm.platform === 'desktop' && (
          <button type="button" className="btn" onClick={() => void savePdf()}>
            <Icon icon={faFilePdf} />
            {t('print_save_pdf')}
          </button>
        )}
        <button type="button" className="btn outline-light" onClick={() => window.close()}>
          <Icon icon={faXmark} />
          {t('close')}
        </button>
      </div>
      <div className="print-sheet">
        {state && kind === 'confrontations' && <Confrontations state={state} />}
        {state && kind === 'confrontations-players' && <PlayerConfrontations state={state} />}
        {state && kind === 'ranking-teams' && <Ranking state={state} group="teams" />}
        {state && kind === 'ranking-players' && <Ranking state={state} group="players" />}
        {state && kind === 'follow' && <FollowSheet state={state} />}
      </div>
    </div>
  )
}
