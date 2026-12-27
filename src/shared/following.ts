import {
  applyAction,
  currentPartyOf,
  entersPlayers,
  entriesOf,
  findTeam,
  hasWithdrawn,
  initialState,
  isEditable,
  isScrum,
  isWaitingForTerrain,
  playerRanking,
  replay,
  teamRanking,
  teamResults,
  teamsOfEntry,
  type ContestAction,
  type ContestFile,
  type ContestState,
  type Team
} from '../engine'
import { awardedScore, entryLabel, playersOf, teamLabel, turnLabel } from './format'
import { t } from './i18n'

/**
 * Suivi d'un concours sur téléphone : ce que Concors rend public quand l'organisateur l'active.
 * Tout est préparé ici, sur l'appareil de l'organisateur : quand il cache les noms, ils ne partent pas.
 */
export const FOLLOW_PAGE = 'https://concors.pedtanca.fr/suivre/'
export const followLink = (code: string): string => `${FOLLOW_PAGE}?c=${code}`

/**
 * Version publique d'un concours : un vrai fichier de concours, que la page de suivi rejoue avec le même moteur.
 * Sans les noms, chaque joueur devient « Joueur n°5 », avec le numéro de son inscription à la mêlée.
 */
export function publicContest(file: ContestFile, code: string, names: boolean): ContestFile {
  let state = initialState(file)
  let next = 1
  const actions = file.actions.flatMap((action): ContestAction[] => {
    const before = state
    state = applyAction(state, action)
    if (action.type !== 'addTeam' && action.type !== 'addLateTeam' && action.type !== 'simulate') return [action]
    const known = new Set(entriesOf(before).map((entry) => entry.id))
    const added = entriesOf(state).filter((entry) => !known.has(entry.id))
    const single = entersPlayers(before)
    const playersFor = (entry: Team): string[] => {
      if (names) return entry.players
      if (single) next = entry.id
      return entry.players.map(() => t('follow_player', { number: next++ }))
    }
    // Une simulation devient de simples inscriptions : elle retrouverait sinon ses propres noms.
    if (action.type === 'simulate') return added.map((entry) => ({ type: 'addTeam', players: playersFor(entry) }))
    return added.map((entry) => ({ ...action, players: playersFor(entry) }))
  })
  return { ...file, id: code, actions, redo: [] }
}

/** Sans les noms, « Joueur n°5 » n'aide qu'à la mêlée, où chacun est inscrit seul. */
export const showsPlayers = (state: ContestState, names: boolean): boolean => names || isScrum(state.configuration)

/** Équipes, ou joueurs à la mêlée tournante, que l'on peut suivre. Avant le tirage d'une mêlée, elles n'existent pas encore. */
export function followable(state: ContestState): Team[] {
  const waiting = isEditable(state.status) && isScrum(state.configuration) && state.configuration.composition !== 'ROTATING_SCRUM'
  return waiting ? [] : entriesOf(state)
}

export interface Situation {
  /** Change quand il y a du nouveau ; la même annonce n'est jamais envoyée deux fois. null : rien à annoncer. */
  key: string | null
  title: string
  detail: string
}

function finalPlace(state: ContestState, id: number): { position: number; count: number } | null {
  const ranks = state.entrants.length > 0 ? playerRanking(state).map((rank) => ({ id: rank.teamId, position: rank.position })) : teamRanking(state).map((rank) => ({ id: rank.team.id, position: rank.position }))
  const rank = ranks.find((entry) => entry.id === id)
  return rank ? { position: rank.position, count: ranks.length } : null
}

/** Où en est une équipe (ou un joueur à la mêlée tournante) : la même phrase sur la page et dans la notification. */
export function situationOf(state: ContestState, entry: Team, names: boolean): Situation {
  if (isEditable(state.status)) return { key: null, title: t('follow_not_started'), detail: '' }
  if (hasWithdrawn(entry)) return { key: null, title: t('team_withdrawn'), detail: '' }
  if (state.status === 'FINISH') {
    const place = finalPlace(state, entry.id)
    return {
      key: place && `fin:${place.position}/${place.count}`,
      title: t('follow_finished'),
      detail: place ? t('follow_place', place) : ''
    }
  }

  const shown = showsPlayers(state, names)
  /** « Tour numéro 2, avec Anna, contre Équipe n°7 (Bruno, Chloé). » */
  const describe = (round: number, team: number, opponent: number): string => {
    const partners = entersPlayers(state) ? (findTeam(state, team)?.players.filter((player) => !entry.players.includes(player)) ?? []) : []
    const players = shown ? playersOf(state, opponent) : ''
    return [
      turnLabel(state, round),
      ...(partners.length > 0 ? [t('scrum_with', { players: partners.join(', ') })] : []),
      `${t('follow_against', { team: teamLabel(state, opponent) })}${players && ` (${players})`}`
    ].join(', ')
  }

  const party = currentPartyOf(state, entry.id)
  if (party) {
    const mine = teamsOfEntry(state, entry.id).some((team) => team.id === party.teamA)
    const [team, opponent] = mine ? [party.teamA, party.teamB] : [party.teamB, party.teamA]
    const waiting = isWaitingForTerrain(party)
    return {
      key: `${party.round}:${team}-${opponent}:${waiting ? 'attente' : (party.terrain ?? 'libre')}`,
      title: waiting ? t('terrain_waiting') : party.terrain !== null ? t('terrain', { number: party.terrain }) : t('follow_play'),
      detail: describe(party.round, team, opponent)
    }
  }

  const last = teamResults(state, entry.id)[0]
  if (!last || last.kind === 'missed') return { key: null, title: t('follow_next_round'), detail: '' }
  if (last.kind === 'bye') {
    return { key: `${last.round}:exempt`, title: t('follow_bye'), detail: `${turnLabel(state, last.round)}, ${t('follow_bye_detail', awardedScore(state))}` }
  }
  return {
    key: `${last.round}:${last.team}-${last.opponent}:${last.points}-${last.opponentPoints}`,
    title: t(last.won ? 'follow_won' : 'follow_lost', { points: last.points, opponent: last.opponentPoints }),
    detail: describe(last.round, last.team!, last.opponent!)
  }
}

/** Annonce envoyée aux téléphones qui suivent cette équipe (champs de l'API). */
export interface Announcement {
  equipe: number
  cle: string
  titre: string
  texte: string
}

/** `file` : la version publique, pour qu'aucun nom caché ne se retrouve dans une annonce. */
export function announcements(file: ContestFile, names: boolean): Announcement[] {
  const state = replay(file)
  return followable(state).flatMap((entry) => {
    const { key, title, detail } = situationOf(state, entry, names)
    if (!key) return []
    return [{ equipe: entry.id, cle: key, titre: `${entryLabel(state, entry)} : ${title}`.slice(0, 120), texte: detail.slice(0, 400) }]
  })
}
