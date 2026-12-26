import { concededPoints, FORMATION_SIZE, isWithin, MINUTES_RANGE, validateConfiguration, winningPoints, type ContestConfiguration } from './configuration'
import { generatePlayerName } from './names'
import { pairTeams, meetingsOf } from './pairing'
import { computeTeamStats, teamRanking } from './ranking'
import { drawPools, hasPools, knockoutComplete, nextFixtures, type Fixture } from './pools'
import { minimumEntries } from './rules'
import {
  drawRotatingTeams,
  drawScrumTeams,
  entersPlayers,
  entriesOf,
  isRotating,
  isScrum,
  MINIMUM_ROTATING_PLAYERS,
  teamsOfEntry
} from './scrum'
import { createRng, randomInt, shuffle, type Rng } from './rng'
import {
  CONTEST_FILE_FORMAT,
  CONTEST_FILE_VERSION,
  ContestError,
  type ContestAction,
  type ContestFile,
  type ContestState,
  type ContestStatus,
  type Party,
  type Round,
  type Team
} from './types'

export const MAX_SIMULATED_TEAMS = 512
export const MAX_TERRAINS = 500

export function isEditable(status: ContestStatus): boolean {
  return status === 'WAITING' || status === 'READY'
}

export function isInProgress(status: ContestStatus): boolean {
  return status === 'START'
}

// ---------------------------------------------------------------------------
// Fichier de concours
// ---------------------------------------------------------------------------

export function createContestFile(params: {
  id: string
  name: string
  configuration: ContestConfiguration
  now: Date
}): ContestFile {
  const name = params.name.trim()
  if (name.length === 0) throw new ContestError('contest_name_not_defined')
  const error = validateConfiguration(params.configuration)
  if (error) throw new ContestError(error)
  const timestamp = params.now.toISOString()
  return {
    format: CONTEST_FILE_FORMAT,
    version: CONTEST_FILE_VERSION,
    id: params.id,
    name,
    createdAt: timestamp,
    updatedAt: timestamp,
    configuration: { ...params.configuration },
    actions: [],
    redo: []
  }
}

export function initialState(file: ContestFile): ContestState {
  return {
    id: file.id,
    name: file.name,
    configuration: file.configuration,
    status: 'WAITING',
    teams: [],
    entrants: [],
    pools: [],
    nextTeamId: 1,
    startOrder: [],
    rounds: [],
    autoNextRound: file.version === 1,
    terrains: 0
  }
}

/** Recalcule l'état du concours en rejouant toutes ses actions. */
export function replay(file: ContestFile): ContestState {
  return file.actions.reduce(applyAction, initialState(file))
}

/**
 * Ajoute une action à l'historique après l'avoir validée ; vide la pile « rétablir ».
 * Le tirage d'un tour et la saisie d'un résultat gardent leur heure, pour la durée des parties.
 */
export function dispatch(file: ContestFile, action: ContestAction, now: Date): ContestFile {
  const timed = stamp(action, now.toISOString())
  applyAction(replay(file), timed)
  return { ...file, actions: [...file.actions, timed], redo: [], updatedAt: now.toISOString() }
}

/** Ajoute l'heure aux actions qui en ont besoin ; les nouveaux tirages évitent les revanches. */
function stamp(action: ContestAction, at: string): ContestAction {
  switch (action.type) {
    case 'start':
    case 'setResult':
    case 'setTerrains':
    case 'addLateTeam':
    case 'withdrawTeam':
      return { ...action, at }
    case 'nextRound':
      return { ...action, at, noRematch: true }
    default:
      return action
  }
}

export function canUndo(file: ContestFile): boolean {
  return file.actions.length > 0
}

export function canRedo(file: ContestFile): boolean {
  return file.redo.length > 0
}

export function undo(file: ContestFile, now: Date): ContestFile {
  const last = file.actions.at(-1)
  if (!last) return file
  return {
    ...file,
    actions: file.actions.slice(0, -1),
    redo: [...file.redo, last],
    updatedAt: now.toISOString()
  }
}

export function redo(file: ContestFile, now: Date): ContestFile {
  const next = file.redo.at(-1)
  if (!next) return file
  return {
    ...file,
    actions: [...file.actions, next],
    redo: file.redo.slice(0, -1),
    updatedAt: now.toISOString()
  }
}

// ---------------------------------------------------------------------------
// Application d'une action
// ---------------------------------------------------------------------------

export function applyAction(state: ContestState, action: ContestAction): ContestState {
  switch (action.type) {
    case 'addTeam':
      return addTeam(state, action.players)
    case 'removeTeam':
      return removeTeam(state, action.teamId)
    case 'simulate':
      return simulate(state, action.count, createRng(action.seed))
    case 'start':
      return start(state, createRng(action.seed), action.at ?? null)
    case 'setResult':
      return setResult(state, action, createRng(action.seed), action.at ?? null)
    case 'nextRound':
      return nextRound(state, createRng(action.seed), action.at ?? null, action.noRematch ?? false)
    case 'correctResult':
      return correctResult(state, action)
    case 'addLateTeam':
      return addLateTeam(state, action.players, action.playNow ?? false, action.at ?? null)
    case 'withdrawTeam':
      return withdrawTeam(state, action.teamId, action.at ?? null)
    case 'setTerrains':
      return setTerrains(state, action.count, action.at ?? null)
    case 'setMinutes':
      return setMinutes(state, action.minutes)
    case 'finish':
      return finish(state)
  }
}

/** Prêt à démarrer : assez d'équipes, ou assez de joueurs pour une mêlée. */
function statusForEntries(state: ContestState, count: number): ContestStatus {
  return count >= minimumEntries(state.configuration) ? 'READY' : 'WAITING'
}

/** Joueurs par inscription : un seul tant que les équipes ne sont pas tirées, ou si elles changent à chaque tour. */
export function entrySize(state: ContestState): number {
  return entersPlayers(state) ? 1 : FORMATION_SIZE[state.configuration.formation]
}

function assertEditable(state: ContestState): void {
  if (!isEditable(state.status)) throw new ContestError('contest_not_editable')
}

/** Joueurs d'une nouvelle équipe, vérifiés : ni trop, ni trop peu, et aucun déjà inscrit. */
function checkPlayers(state: ContestState, rawPlayers: readonly string[]): string[] {
  // Comme dans l'ancienne version, une équipe peut être inscrite incomplète :
  // de 1 joueur jusqu'au nombre prévu par la formation. Les champs vides sont ignorés.
  const size = entrySize(state)
  const players = rawPlayers.map((name) => name.trim()).filter((name) => name.length > 0)
  if (players.length === 0 || players.length > size) {
    throw new ContestError('complete_form')
  }
  const inTeam = new Set<string>()
  for (const name of players) {
    const key = name.toLowerCase()
    if (inTeam.has(key)) throw new ContestError('contest_add_player_exception_username_already_used', { name })
    inTeam.add(key)
  }
  const taken = new Set(entriesOf(state).flatMap((entry) => entry.players.map((p) => p.toLowerCase())))
  const duplicate = players.find((name) => taken.has(name.toLowerCase()))
  if (duplicate) {
    throw new ContestError(
      entersPlayers(state) ? 'scrum_player_already_registered' : 'contest_add_team_exception_players_already_in_list',
      { username: duplicate }
    )
  }
  return players
}

function addTeam(state: ContestState, rawPlayers: readonly string[]): ContestState {
  assertEditable(state)
  const players = checkPlayers(state, rawPlayers)
  const teams = [...state.teams, { id: state.nextTeamId, players }]
  return { ...state, teams, nextTeamId: state.nextTeamId + 1, status: statusForEntries(state, teams.length) }
}

function removeTeam(state: ContestState, teamId: number): ContestState {
  assertEditable(state)
  if (!state.teams.some((team) => team.id === teamId)) throw new ContestError('contest_team_not_found')
  const teams = state.teams.filter((team) => team.id !== teamId)
  return { ...state, teams, status: statusForEntries(state, teams.length) }
}

function simulate(state: ContestState, count: number, rng: Rng): ContestState {
  assertEditable(state)
  if (!Number.isInteger(count) || count < 1 || count > MAX_SIMULATED_TEAMS) {
    throw new ContestError('simulate_invalid_count', { max: String(MAX_SIMULATED_TEAMS) })
  }
  const size = entrySize(state)
  const taken = new Set(state.teams.flatMap((team) => team.players.map((p) => p.toLowerCase())))
  let next = state
  for (let i = 0; i < count; i++) {
    const players: string[] = []
    for (let p = 0; p < size; p++) {
      const name = generatePlayerName(rng, taken)
      taken.add(name.toLowerCase())
      players.push(name)
    }
    next = addTeam(next, players)
  }
  return next
}

/** Démarrage : une mêlée tire d'abord ses équipes, gardées jusqu'à la fin ; puis le premier tour est tiré. */
function start(state: ContestState, rng: Rng, at: string | null): ContestState {
  if (state.status !== 'READY') throw new ContestError('contest_not_ready')
  const { configuration } = state
  if (isRotating(configuration)) {
    const startOrder = shuffle(
      state.teams.map((entrant) => entrant.id),
      rng
    )
    const started: ContestState = { ...state, status: 'START', entrants: state.teams, teams: [], nextTeamId: 1, startOrder, rounds: [] }
    return drawRotatingRound(started, 1, rng, at)
  }
  const teams = isScrum(configuration) ? drawScrumTeams(state.teams, configuration.formation, rng) : state.teams
  const nextTeamId = isScrum(configuration) ? teams.length + 1 : state.nextTeamId
  const startOrder = shuffle(
    teams.map((team) => team.id),
    rng
  )
  const started: ContestState = { ...state, status: 'START', teams, nextTeamId, startOrder, rounds: [] }
  if (hasPools(configuration)) return drawPoolRound({ ...started, pools: drawPools(startOrder, rng) }, rng, at)
  return { ...started, rounds: [generateRound(started, 1, rng, at)] }
}

/** Tour d'un concours avec poules : les poules, puis la phase finale. */
function drawPoolRound(state: ContestState, rng: Rng, at: string | null): ContestState {
  const fixtures = nextFixtures(state, rng)
  if (fixtures.length === 0) throw new ContestError('pools_nothing_to_draw')
  const number = state.rounds.length + 1
  const parties = createParties(state, number, fixtures, at).map((party) => {
    // Une équipe partie perd d'office : le tableau continue sans elle.
    const gone = (id: number): boolean => state.teams.some((team) => team.id === id && hasWithdrawn(team))
    if (!gone(party.teamA) && !gone(party.teamB)) return party
    const winner = gone(party.teamA) ? party.teamB : party.teamA
    return { ...withResult(state, party, { winner, loserScore: concededPoints(state.configuration) }), terrain: null, startedAt: at, finishedAt: at }
  })
  // Un terrain donné à une partie gagnée d'office passe à la première partie qui attend.
  return assignFreeTerrains({ ...state, rounds: [...state.rounds, { number, parties, bye: null }] }, at)
}

/** Tour de mêlée tournante : de nouvelles équipes, qui s'ajoutent à celles des tours d'avant. */
function drawRotatingRound(state: ContestState, number: number, rng: Rng, at: string | null): ContestState {
  const { teams, pairs, bye } = drawRotatingTeams(state, number, rng)
  return {
    ...state,
    teams: [...state.teams, ...teams],
    nextTeamId: state.nextTeamId + teams.length,
    rounds: [...state.rounds, { number, parties: createParties(state, number, versus(pairs), at), bye }]
  }
}

/**
 * Tour suivant du parcours « nombre de parties non défini », quand les équipes durent tout le concours :
 * les équipes sont appariées dans l'ordre du classement (1re contre 2e, 3e contre 4e…).
 * Si leur nombre est impair, une équipe est exemptée et gagne 13 à 6 : elle est tirée
 * au sort parmi celles qui ont eu le moins d'exemptions. Les équipes qui ont abandonné ne sont plus tirées.
 * Avec `noRematch`, deux équipes ne se rencontrent pas une deuxième fois tant que c'est possible.
 */
export function generateRound(
  state: ContestState,
  number: number,
  rng: Rng,
  drawnAt: string | null = null,
  noRematch = false
): Round {
  let order = teamRanking(state)
    .filter((rank) => !hasWithdrawn(rank.team))
    .map((rank) => rank.team.id)
  let bye: number | null = null
  let byeCandidates: number[] = []
  if (order.length % 2 !== 0) {
    const stats = computeTeamStats(state)
    const byes = (id: number): number => stats.get(id)?.byes ?? 0
    const fewest = Math.min(...order.map(byes))
    const candidates = order.filter((id) => byes(id) === fewest)
    if (noRematch) {
      byeCandidates = shuffle(candidates, rng)
    } else {
      bye = candidates[randomInt(rng, candidates.length)] ?? null
      order = order.filter((id) => id !== bye)
    }
  }
  if (noRematch) {
    const drawn = pairTeams(order, byeCandidates, meetingsOf(state.rounds))
    bye = drawn.bye
    order = drawn.pairs.flat()
  }
  const pairs: [number, number][] = []
  for (let i = 0; i + 1 < order.length; i += 2) pairs.push([order[i] as number, order[i + 1] as number])
  return { number, parties: createParties(state, number, versus(pairs), drawnAt), bye }
}

const versus = (pairs: readonly [number, number][]): Fixture[] => pairs.map(([teamA, teamB]) => ({ teamA, teamB }))

/** Parties d'un tour qui vient d'être tiré, avec leur terrain. */
function createParties(state: ContestState, number: number, fixtures: readonly Fixture[], drawnAt: string | null): Party[] {
  return fixtures.map((fixture, index) => {
    // Avec des terrains : les premières parties reçoivent les terrains 1, 2… ; les autres attendent.
    const terrain = state.terrains > 0 && index < state.terrains ? index + 1 : null
    const waiting = state.terrains > 0 && terrain === null
    return {
      id: `r${number}-p${index + 1}`,
      round: number,
      ...fixture,
      winner: null,
      pointsA: null,
      pointsB: null,
      drawnAt,
      finishedAt: null,
      terrain,
      startedAt: waiting ? null : drawnAt
    }
  })
}

/** Partie qui attend qu'un terrain se libère pour commencer. */
export function isWaitingForTerrain(party: Party): boolean {
  return party.winner === null && party.terrain === null && party.startedAt === null && party.drawnAt !== null
}

/**
 * Donne les terrains libres (de 1 au nombre de terrains) aux parties en attente du tour en cours,
 * dans l'ordre des parties. Sans terrains (0), les parties en attente commencent simplement.
 */
function assignFreeTerrains(state: ContestState, at: string | null): ContestState {
  const current = state.rounds.at(-1)
  if (state.status !== 'START' || !current) return state
  const busy = new Set(current.parties.filter((p) => p.winner === null && p.terrain !== null).map((p) => p.terrain))
  const free: number[] = []
  for (let terrain = 1; terrain <= state.terrains; terrain++) if (!busy.has(terrain)) free.push(terrain)
  let changed = false
  const parties = current.parties.map((party) => {
    if (party.winner !== null || party.terrain !== null) return party
    if (state.terrains === 0) {
      if (party.startedAt !== null) return party
      changed = true
      return { ...party, startedAt: at }
    }
    const terrain = free.shift()
    if (terrain === undefined) return party
    changed = true
    return { ...party, terrain, startedAt: party.startedAt ?? at }
  })
  if (!changed) return state
  return { ...state, rounds: [...state.rounds.slice(0, -1), { ...current, parties }] }
}

/** Nombre de terrains, modifiable à tout moment : les parties en attente reçoivent aussitôt les terrains ajoutés. */
function setTerrains(state: ContestState, count: number, at: string | null): ContestState {
  if (state.status === 'FINISH') throw new ContestError('terrains_contest_finished')
  if (!Number.isInteger(count) || count < 0 || count > MAX_TERRAINS) {
    throw new ContestError('terrains_invalid_count', { max: String(MAX_TERRAINS) })
  }
  return assignFreeTerrains({ ...state, terrains: count }, at)
}

/** Durée limite des parties, en cours comme à venir. Les résultats déjà saisis ne changent pas. */
function setMinutes(state: ContestState, minutes: number | null): ContestState {
  if (state.status === 'FINISH') throw new ContestError('time_limit_contest_finished')
  const { minutes: _, ...configuration } = state.configuration
  if (minutes === null) return { ...state, configuration }
  if (!isWithin(minutes, MINUTES_RANGE)) throw new ContestError('time_limit_invalid')
  return { ...state, configuration: { ...configuration, minutes } }
}

/**
 * L'équipe gagnante peut-elle avoir moins de points que le score à atteindre ? Oui avec une durée limite,
 * et pour corriger une partie que le temps avait arrêtée, même si la limite a été retirée depuis.
 */
export function canStopEarly(state: ContestState, party: Party): boolean {
  if (state.configuration.minutes !== undefined) return true
  return party.winner !== null && Math.max(party.pointsA ?? 0, party.pointsB ?? 0) < winningPoints(state.configuration)
}

interface Result {
  winner: number
  loserScore: number
  winnerScore?: number
}

/**
 * La partie avec son résultat : le score à atteindre pour l'équipe gagnante, moins pour l'autre.
 * Quand le temps arrête la partie, l'équipe gagnante peut avoir moins de points, mais toujours plus que l'autre.
 */
function withResult(state: ContestState, party: Party, { winner, loserScore, winnerScore }: Result): Party {
  if (winner !== party.teamA && winner !== party.teamB) throw new ContestError('contest_party_invalid_winner')
  const target = winningPoints(state.configuration)
  const points = winnerScore ?? target
  const allowed = Number.isInteger(points) && (points === target || (points < target && canStopEarly(state, party)))
  if (!allowed || !Number.isInteger(loserScore) || loserScore < 0 || loserScore >= points) {
    throw new ContestError('contest_party_invalid_score')
  }
  return {
    ...party,
    winner,
    pointsA: winner === party.teamA ? points : loserScore,
    pointsB: winner === party.teamB ? points : loserScore
  }
}

function setResult(
  state: ContestState,
  { partyId, ...result }: Result & { partyId: string },
  rng: Rng,
  at: string | null
): ContestState {
  if (state.status !== 'START') throw new ContestError('contest_not_in_progress')
  const current = state.rounds.at(-1)
  const party = current?.parties.find((p) => p.id === partyId)
  if (!current || !party) throw new ContestError('contest_party_not_found')
  if (party.winner !== null) throw new ContestError('contest_party_already_finished')
  const finished: Party = { ...withResult(state, party, result), finishedAt: at }
  const round: Round = {
    ...current,
    parties: current.parties.map((p) => (p.id === partyId ? finished : p))
  }
  // Le terrain libéré passe à la première partie qui l'attendait.
  const updated = assignFreeTerrains({ ...state, rounds: [...state.rounds.slice(0, -1), round] }, at)
  // Anciens fichiers seulement : le tour suivant était tiré tout de suite.
  if (!state.autoNextRound || !isRoundComplete(updated)) return updated
  return { ...updated, rounds: [...updated.rounds, generateRound(updated, round.number + 1, rng, at)] }
}

/**
 * Corrige le résultat d'une partie déjà terminée, même d'un ancien tour ou d'un concours terminé.
 * Le classement est recalculé ; les tours déjà tirés gardent leurs rencontres.
 */
function correctResult(state: ContestState, { partyId, ...result }: Result & { partyId: string }): ContestState {
  if (isEditable(state.status)) throw new ContestError('contest_not_in_progress')
  const party = state.rounds.flatMap((round) => round.parties).find((p) => p.id === partyId)
  if (!party) throw new ContestError('contest_party_not_found')
  if (party.winner === null) throw new ContestError('contest_party_not_finished')
  if (result.winner !== party.winner && isWinnerLocked(state, party)) throw new ContestError('pools_winner_locked')
  const corrected = withResult(state, party, result)
  const rounds = state.rounds.map((round) =>
    round.parties.includes(party) ? { ...round, parties: round.parties.map((p) => (p === party ? corrected : p)) } : round
  )
  return { ...state, rounds }
}

/**
 * Inscrit une équipe arrivée après le démarrage. Elle entre au prochain tirage, ou joue tout de suite
 * contre l'équipe exemptée du tour en cours. Chaque tour manqué compte comme une défaite.
 */
function addLateTeam(state: ContestState, rawPlayers: readonly string[], playNow: boolean, at: string | null): ContestState {
  const current = state.rounds.at(-1)
  if (state.status !== 'START' || !current) throw new ContestError('contest_not_in_progress')
  if (hasPools(state.configuration)) throw new ContestError('pools_no_late_team')
  const players = checkPlayers(state, rawPlayers)
  if (isRotating(state.configuration)) {
    // Un joueur seul : il sera placé dans une équipe au prochain tirage.
    const id = Math.max(...state.entrants.map((entrant) => entrant.id)) + 1
    return {
      ...state,
      entrants: [...state.entrants, { id, players, joinedRound: current.number + 1 }],
      startOrder: [...state.startOrder, id]
    }
  }
  const id = state.nextTeamId
  const opponent = playNow ? lateTeamOpponent(state) : null
  if (playNow && opponent === null) throw new ContestError('contest_late_team_no_opponent')
  const added: ContestState = {
    ...state,
    teams: [...state.teams, { id, players, joinedRound: opponent === null ? current.number + 1 : current.number }],
    startOrder: [...state.startOrder, id],
    nextTeamId: id + 1
  }
  if (opponent === null) return added
  const party: Party = {
    id: `r${current.number}-p${current.parties.length + 1}`,
    round: current.number,
    teamA: opponent,
    teamB: id,
    winner: null,
    pointsA: null,
    pointsB: null,
    drawnAt: at,
    finishedAt: null,
    terrain: null,
    startedAt: null
  }
  const round: Round = { ...current, parties: [...current.parties, party], bye: null }
  return assignFreeTerrains({ ...added, rounds: [...state.rounds.slice(0, -1), round] }, at)
}

/**
 * Abandon d'une équipe : elle garde ses résultats mais n'est plus tirée. Sa partie en cours est gagnée
 * par l'adversaire 13 à 6, comme une exemption ; l'organisateur peut corriger ce score ensuite.
 */
function withdrawTeam(state: ContestState, teamId: number, at: string | null): ContestState {
  const current = state.rounds.at(-1)
  if (state.status !== 'START' || !current) throw new ContestError('contest_not_in_progress')
  if (isRotating(state.configuration)) return withdrawPlayer(state, teamId, current.number)
  const team = findTeam(state, teamId)
  if (!team) throw new ContestError('contest_team_not_found')
  if (hasWithdrawn(team)) throw new ContestError('contest_team_already_withdrawn')
  if (activeTeams(state).length <= 2) throw new ContestError('contest_withdraw_minimum')
  const teams = state.teams.map((other) => (other.id === teamId ? { ...other, withdrawnRound: current.number } : other))
  const parties = current.parties.map((party) => {
    if (party.winner !== null || (party.teamA !== teamId && party.teamB !== teamId)) return party
    const opponent = party.teamA === teamId ? party.teamB : party.teamA
    return { ...withResult(state, party, { winner: opponent, loserScore: concededPoints(state.configuration) }), finishedAt: at }
  })
  // Le terrain libéré passe à la première partie qui l'attendait.
  return assignFreeTerrains({ ...state, teams, rounds: [...state.rounds.slice(0, -1), { ...current, parties }] }, at)
}

/**
 * Départ d'un joueur de mêlée tournante : il n'est plus tiré ensuite. Sa partie en cours n'est pas perdue
 * d'office, car elle compte aussi pour ses partenaires : l'organisateur saisit le score joué.
 */
function withdrawPlayer(state: ContestState, id: number, round: number): ContestState {
  const player = state.entrants.find((entrant) => entrant.id === id)
  if (!player) throw new ContestError('scrum_player_not_found')
  if (hasWithdrawn(player)) throw new ContestError('scrum_player_already_withdrawn')
  if (state.entrants.filter((entrant) => !hasWithdrawn(entrant)).length <= MINIMUM_ROTATING_PLAYERS) {
    throw new ContestError('scrum_withdraw_minimum', { minimum: String(MINIMUM_ROTATING_PLAYERS) })
  }
  return { ...state, entrants: state.entrants.map((entrant) => (entrant === player ? { ...entrant, withdrawnRound: round } : entrant)) }
}

/**
 * Tirage du tour suivant, lancé par l'organisateur une fois toutes les parties du tour jouées.
 * Rien n'est tiré d'avance : si le concours s'arrête là, l'exemption d'un tour jamais joué
 * ne donne pas une victoire de plus à une équipe.
 */
function nextRound(state: ContestState, rng: Rng, at: string | null, noRematch: boolean): ContestState {
  if (state.status !== 'START') throw new ContestError('contest_not_in_progress')
  const last = state.rounds.at(-1)
  if (!last || !isRoundComplete(state)) throw new ContestError('contest_round_not_complete')
  if (hasPools(state.configuration)) return drawPoolRound(state, rng, at)
  if (isRotating(state.configuration)) return drawRotatingRound(state, last.number + 1, rng, at)
  return { ...state, rounds: [...state.rounds, generateRound(state, last.number + 1, rng, at, noRematch)] }
}

/**
 * Termine le concours. Un dernier tour tiré mais pas commencé est retiré ;
 * un tour commencé doit être terminé, pour que toutes les équipes aient joué autant de parties.
 */
function finish(state: ContestState): ContestState {
  if (state.status !== 'START') throw new ContestError('contest_not_in_progress')
  const last = state.rounds.at(-1)
  const unplayed = last !== undefined && last.parties.every((party) => party.winner === null)
  if (!unplayed && !state.autoNextRound && !isRoundComplete(state)) {
    throw new ContestError('contest_round_not_complete')
  }
  if (!unplayed) return { ...state, status: 'FINISH' }
  // Mêlée tournante : les équipes du tour retiré disparaissent avec lui.
  const teams = state.teams.filter((team) => team.round === undefined || team.round !== last.number)
  return { ...state, status: 'FINISH', teams, rounds: state.rounds.slice(0, -1) }
}

// ---------------------------------------------------------------------------
// Lectures
// ---------------------------------------------------------------------------

export function findTeam(state: ContestState, teamId: number): Team | undefined {
  return state.teams.find((team) => team.id === teamId)
}

export function hasWithdrawn(team: Team): boolean {
  return team.withdrawnRound !== undefined
}

/** Équipes encore en jeu, sans celles qui ont abandonné. */
export function activeTeams(state: ContestState): Team[] {
  return state.teams.filter((team) => !hasWithdrawn(team))
}

/** Équipe exemptée du tour en cours, qui peut jouer contre une équipe arrivée en retard. */
export function lateTeamOpponent(state: ContestState): number | null {
  const current = state.rounds.at(-1)
  if (state.status !== 'START' || !current || current.bye === null || isRoundComplete(state)) return null
  if (isRotating(state.configuration)) return null
  const team = findTeam(state, current.bye)
  return team && !hasWithdrawn(team) ? team.id : null
}

/** Parties terminées d'un inscrit, de la plus récente à la plus ancienne, avec leur numéro dans le tour. */
export function finishedPartiesOf(state: ContestState, entryId: number): { party: Party; number: number }[] {
  const teams = new Set(teamsOfEntry(state, entryId).map((team) => team.id))
  return state.rounds
    .flatMap((round) => round.parties.map((party, index) => ({ party, number: index + 1 })))
    .filter(({ party }) => party.winner !== null && (teams.has(party.teamA) || teams.has(party.teamB)))
    .reverse()
}

/** Toutes les parties du dernier tour ont un résultat : le tour suivant peut être tiré. */
export function isRoundComplete(state: ContestState): boolean {
  const last = state.rounds.at(-1)
  return state.status === 'START' && last !== undefined && last.parties.every((party) => party.winner !== null)
}

/** Poules et phase finale : le gagnant d'un tour ne change plus une fois le suivant tiré à partir de lui. */
export function isWinnerLocked(state: ContestState, party: Party): boolean {
  return hasPools(state.configuration) && party.round < state.rounds.length
}

/** Un autre tour peut être tiré : toujours, sauf quand la phase finale a donné ses vainqueurs. */
export function canDrawNextRound(state: ContestState): boolean {
  return isRoundComplete(state) && !(hasPools(state.configuration) && knockoutComplete(state))
}

/** Le concours peut être terminé : tour en cours fini, ou tiré sans qu'aucune partie n'ait été jouée. */
export function canFinish(state: ContestState): boolean {
  if (state.status !== 'START') return false
  const last = state.rounds.at(-1)
  return state.autoNextRound || isRoundComplete(state) || (last?.parties.every((party) => party.winner === null) ?? true)
}

/**
 * Durée d'une partie en minutes : du tirage de son tour à la saisie du résultat, ou jusqu'à
 * maintenant si elle est en cours. Inconnue (null) pour les parties enregistrées sans heure.
 */
export function partyMinutes(party: Party, now: Date): number | null {
  const began = party.startedAt ?? party.drawnAt
  if (!began || isWaitingForTerrain(party)) return null
  const end = party.finishedAt ? Date.parse(party.finishedAt) : party.winner === null ? now.getTime() : NaN
  const start = Date.parse(began)
  if (Number.isNaN(start) || Number.isNaN(end)) return null
  return Math.max(0, Math.floor((end - start) / 60000))
}

/** Parties du tour en cours qui n'ont pas encore de résultat. */
export function partiesInProgress(state: ContestState): Party[] {
  if (state.status !== 'START') return []
  return state.rounds.at(-1)?.parties.filter((party) => party.winner === null) ?? []
}

/** Partie en cours d'un inscrit, s'il y en a une. */
export function currentPartyOf(state: ContestState, entryId: number): Party | undefined {
  const teams = new Set(teamsOfEntry(state, entryId).map((team) => team.id))
  return partiesInProgress(state).find((party) => teams.has(party.teamA) || teams.has(party.teamB))
}

/** Inscrits dans l'ordre d'affichage : ordre du tirage une fois le concours lancé, ou d'inscription pour des joueurs. */
export function displayedTeams(state: ContestState): Team[] {
  if (state.entrants.length > 0) return state.entrants
  if (state.startOrder.length === 0) return state.teams
  return state.startOrder
    .map((id) => findTeam(state, id))
    .filter((team): team is Team => team !== undefined)
}

export function playerCount(state: ContestState): number {
  return entriesOf(state).reduce((sum, entry) => sum + entry.players.length, 0)
}
