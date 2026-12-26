import type { ContestConfiguration } from './configuration'

/** Cycle de vie d'un concours (mêmes états que l'ancienne version). */
export type ContestStatus = 'WAITING' | 'READY' | 'START' | 'FINISH'

export interface Team {
  /** Numéro d'équipe, attribué à l'inscription et jamais réutilisé. */
  id: number
  players: string[]
  /** Premier tour joué par une équipe arrivée en retard ; les tours d'avant comptent comme perdus. */
  joinedRound?: number
  /** Tour pendant (ou après) lequel l'équipe a abandonné : elle n'est plus tirée ensuite. */
  withdrawnRound?: number
  /** Mêlée tournante : tour pour lequel l'équipe a été tirée, et son numéro dans ce tour (1, 2…). */
  round?: number
  number?: number
}

/** Étape d'une poule : première partie, entre gagnants, entre perdants, barrage. */
export type PoolStage = 'OPENING' | 'WINNERS' | 'LOSERS' | 'BARRAGE'

/** Tableau de la phase finale : concours A (équipes qualifiées) ou B (équipes éliminées des poules). */
export type Bracket = 'A' | 'B'

export interface Party {
  id: string
  round: number
  teamA: number
  teamB: number
  winner: number | null
  pointsA: number | null
  pointsB: number | null
  /** Heure du tirage du tour (ISO 8601), absente des fichiers enregistrés avant son ajout. */
  drawnAt: string | null
  /**
   * Terrain où se joue la partie (1, 2…), ou null : concours sans terrains, ou partie en attente
   * qu'un terrain se libère.
   */
  terrain: number | null
  /** Heure à laquelle la partie a commencé : le tirage, ou l'attribution de son terrain si elle a attendu. */
  startedAt: string | null
  /** Heure de la saisie du résultat. */
  finishedAt: string | null
  /** Partie de poule : numéro de la poule et étape. */
  pool?: number
  stage?: PoolStage
  /** Partie de la phase finale : son tableau. */
  bracket?: Bracket
}

export interface Round {
  number: number
  parties: Party[]
  /** Équipe exempte de ce tour, déclarée gagnante (13 à 6 en 13 points). */
  bye: number | null
}

export interface Stats {
  wins: number
  losses: number
  pointsScored: number
  pointsConceded: number
  partiesPlayed: number
  /** Points de parcours : un par partie jouée et un par exemption. */
  coursePoints: number
  byes: number
}

/**
 * Actions enregistrées dans l'historique d'un concours.
 * `winnerScore` : points de l'équipe gagnante quand le temps a arrêté la partie avant le score à atteindre.
 */
export type ContestAction =
  | { type: 'addTeam'; players: string[] }
  | { type: 'removeTeam'; teamId: number }
  | { type: 'simulate'; count: number; seed: number }
  | { type: 'start'; seed: number; at?: string }
  | { type: 'setResult'; partyId: string; winner: number; loserScore: number; winnerScore?: number; seed: number; at?: string }
  /** `noRematch` : tirage qui évite les revanches ; absent des tirages enregistrés avant la version 3.1. */
  | { type: 'nextRound'; seed: number; at?: string; noRematch?: boolean }
  /** Corrige le résultat d'une partie terminée, quel que soit son tour. */
  | { type: 'correctResult'; partyId: string; winner: number; loserScore: number; winnerScore?: number }
  /** Équipe inscrite après le démarrage ; `playNow` : elle joue tout de suite contre l'équipe exemptée. */
  | { type: 'addLateTeam'; players: string[]; playNow?: boolean; at?: string }
  | { type: 'withdrawTeam'; teamId: number; at?: string }
  | { type: 'setTerrains'; count: number; at?: string }
  /** Durée limite des parties, modifiable pendant le concours ; null : sans limite. */
  | { type: 'setMinutes'; minutes: number | null }
  | { type: 'finish' }

export const CONTEST_FILE_FORMAT = 'petanquemanager/contest'
/**
 * 1 : le tour suivant était tiré automatiquement dès la dernière partie saisie.
 * 2 : l'organisateur lance lui-même le tirage de chaque tour (action « nextRound »).
 */
export const CONTEST_FILE_VERSION = 2
export type ContestFileVersion = 1 | 2

/** Ce qui est enregistré sur disque : la configuration et l'historique des actions. */
export interface ContestFile {
  format: typeof CONTEST_FILE_FORMAT
  version: ContestFileVersion
  id: string
  name: string
  createdAt: string
  updatedAt: string
  configuration: ContestConfiguration
  actions: ContestAction[]
  /** Actions annulées, rejouables par « rétablir ». */
  redo: ContestAction[]
}

/** État calculé en rejouant l'historique. */
export interface ContestState {
  id: string
  name: string
  configuration: ContestConfiguration
  status: ContestStatus
  /** Équipes dans l'ordre d'inscription. */
  teams: Team[]
  /**
   * Mêlée tournante démarrée : les joueurs inscrits, chacun comme une « équipe » d'une personne.
   * Les équipes de `teams` ne durent alors qu'un tour. Vide pour les autres concours.
   */
  entrants: Team[]
  /** Équipes de chaque poule, dans l'ordre du tirage ; vide pour les concours sans poules. */
  pools: number[][]
  nextTeamId: number
  /** Ordre tiré au sort au démarrage ; départage les égalités au classement. */
  startOrder: number[]
  rounds: Round[]
  /** Fichiers de version 1 : le tour suivant est tiré dès que le tour en cours est terminé. */
  autoNextRound: boolean
  /** Nombre de terrains disponibles ; 0 : le concours ne gère pas les terrains. */
  terrains: number
}

/** Erreur métier : `key` est une clé de traduction, `params` ses variables (%nom%). */
export class ContestError extends Error {
  readonly key: string
  readonly params: Record<string, string>

  constructor(key: string, params: Record<string, string> = {}) {
    super(key)
    this.name = 'ContestError'
    this.key = key
    this.params = params
  }
}
