/**
 * Configuration d'un concours : les 4 choix de l'assistant de création.
 * L'ordre des listes reprend celui de l'ancienne version (enums Java).
 */

export const DISCIPLINES = ['PETANQUE', 'PROVENCAL', 'LYONNAISE'] as const
export type Discipline = (typeof DISCIPLINES)[number]

export const COURSES = [
  'POOLS_DAM',
  'POOLS_POINTS',
  'SPECIAL_POOLS',
  'FRAMING',
  'FRAMING_ALL_TEAMS_MEET',
  'FRAMING_NO_LIMIT'
] as const
export type Course = (typeof COURSES)[number]

export const COMPOSITIONS = ['SELECTION', 'SCRUM', 'ROTATING_SCRUM'] as const
export type Composition = (typeof COMPOSITIONS)[number]

export const FORMATIONS = ['ONE_ON_ONE', 'DOUBLETS', 'TRIPLETS'] as const
export type Formation = (typeof FORMATIONS)[number]

export interface ContestConfiguration {
  discipline: Discipline
  course: Course
  composition: Composition
  formation: Formation
  /** Poules : les équipes éliminées jouent un concours B. */
  consolation?: boolean
  /** Points pour gagner une partie ; absent : 13. */
  points?: number
  /** Durée limite d'une partie, en minutes ; absent : sans limite. */
  minutes?: number
}

export const DEFAULT_POINTS = 13
/** Choix courants proposés à la création, en plus d'une valeur sur mesure ; null : sans limite de temps. */
export const POINTS_CHOICES: readonly number[] = [13, 11, 9, 7]
export const MINUTES_CHOICES: readonly (number | null)[] = [null, 45, 60, 75, 90]
/** Valeurs acceptées, à la création comme dans un fichier. */
export const POINTS_RANGE = { min: 5, max: 21 }
export const MINUTES_RANGE = { min: 5, max: 240 }

export function isWithin(value: number | undefined, { min, max }: { min: number; max: number }): boolean {
  return value === undefined || (Number.isInteger(value) && value >= min && value <= max)
}

/** Points de l'équipe qui gagne une partie jouée jusqu'au bout. */
export function winningPoints(configuration: ContestConfiguration): number {
  return configuration.points ?? DEFAULT_POINTS
}

/** Points encaissés lors d'une victoire d'office : 6 quand on joue en 13 points, 5 en 11 points. */
export function concededPoints(configuration: ContestConfiguration): number {
  return Math.floor(winningPoints(configuration) / 2)
}

/** Nombre de joueurs par équipe. */
export const FORMATION_SIZE: Record<Formation, number> = {
  ONE_ON_ONE: 1,
  DOUBLETS: 2,
  TRIPLETS: 3
}

/** Compositions proposées pour chaque déroulement (règles de l'ancienne version). */
export const COURSE_COMPOSITIONS: Record<Course, readonly Composition[]> = {
  POOLS_DAM: ['SELECTION', 'SCRUM'],
  POOLS_POINTS: ['SELECTION', 'SCRUM'],
  SPECIAL_POOLS: ['SELECTION'],
  FRAMING: ['SELECTION', 'SCRUM'],
  FRAMING_ALL_TEAMS_MEET: ['SELECTION', 'SCRUM'],
  FRAMING_NO_LIMIT: ['SELECTION', 'SCRUM', 'ROTATING_SCRUM']
}

/** Formations proposées pour chaque composition : pas de mêlée en tête-à-tête. */
export const COMPOSITION_FORMATIONS: Record<Composition, readonly Formation[]> = {
  SELECTION: ['ONE_ON_ONE', 'DOUBLETS', 'TRIPLETS'],
  SCRUM: ['DOUBLETS', 'TRIPLETS'],
  ROTATING_SCRUM: ['DOUBLETS', 'TRIPLETS']
}

/**
 * Ce que le logiciel sait faire aujourd'hui : un nombre de parties au choix ou des poules
 * avec phase finale, en équipes formées ou à la mêlée, tournante ou non.
 * L'assistant ne montre que ces choix.
 */
export const AVAILABLE_COURSES: readonly Course[] = ['FRAMING_NO_LIMIT', 'POOLS_DAM']
export const AVAILABLE_COMPOSITIONS: readonly Composition[] = ['SELECTION', 'SCRUM', 'ROTATING_SCRUM']

export const DEFAULT_CONFIGURATION: ContestConfiguration = {
  discipline: 'PETANQUE',
  course: 'FRAMING_NO_LIMIT',
  composition: 'SELECTION',
  formation: 'ONE_ON_ONE'
}

/** Clés de traduction (libellé, description) de chaque valeur. */
export const LABELS = {
  discipline: {
    PETANQUE: ['contest_discipline_petanque', 'contest_configuration_discipline_petanque'],
    PROVENCAL: ['contest_discipline_provencal', 'contest_configuration_discipline_petanque_provencal'],
    LYONNAISE: ['contest_discipline_lyonnaise', 'contest_configuration_discipline_petanque_lyonnaise']
  },
  course: {
    POOLS_DAM: ['contest_course_pools_dam', 'contest_configuration_course_pools_dam_description'],
    POOLS_POINTS: ['contest_course_pools_points', 'contest_configuration_course_pools_points_description'],
    SPECIAL_POOLS: ['contest_course_special_pools', 'contest_configuration_course_special_pools_description'],
    FRAMING: ['contest_course_framing', 'contest_configuration_course_framing_description'],
    FRAMING_ALL_TEAMS_MEET: [
      'contest_course_all_teams_meet',
      'contest_configuration_course_framing_all_teams_meet_description'
    ],
    FRAMING_NO_LIMIT: ['contest_course_framing_no_limite', 'contest_course_framing_no_limite_description']
  },
  composition: {
    SELECTION: ['contest_composition_by_selection', 'contest_configuration_composition_selection_description'],
    SCRUM: ['contest_composition_by_scrum', 'contest_configuration_composition_scrum_description'],
    ROTATING_SCRUM: [
      'contest_composition_by_rotating_scrum',
      'contest_configuration_composition_scrum_rotating_description'
    ]
  },
  formation: {
    ONE_ON_ONE: ['contest_formation_one_on_one', 'contest_configuration_formation_one_on_one'],
    DOUBLETS: ['contest_formation_doublets', 'contest_configuration_formation_doublets'],
    TRIPLETS: ['contest_formation_triplets', 'contest_configuration_formation_triplets']
  }
} as const satisfies {
  discipline: Record<Discipline, readonly [string, string]>
  course: Record<Course, readonly [string, string]>
  composition: Record<Composition, readonly [string, string]>
  formation: Record<Formation, readonly [string, string]>
}

export function isCourseAvailable(course: Course): boolean {
  return AVAILABLE_COURSES.includes(course)
}

export function isCompositionAvailable(composition: Composition): boolean {
  return AVAILABLE_COMPOSITIONS.includes(composition)
}

/**
 * Vérifie une configuration. Renvoie la clé de traduction de l'erreur, ou null si elle est valide.
 */
export function validateConfiguration(configuration: ContestConfiguration): string | null {
  const { course, composition, formation } = configuration
  if (formation === 'ONE_ON_ONE' && composition !== 'SELECTION') {
    return 'contest_configuration_failed_caused_by_invalid_formation'
  }
  if (composition === 'ROTATING_SCRUM' && course !== 'FRAMING_NO_LIMIT') {
    return 'contest_for_use_rotating_scrum_needed_framing_no_limit'
  }
  if (!COURSE_COMPOSITIONS[course].includes(composition)) {
    return 'contest_configuration_not_available'
  }
  if (!COMPOSITION_FORMATIONS[composition].includes(formation)) {
    return 'contest_configuration_failed_caused_by_invalid_formation'
  }
  if (!isWithin(configuration.points, POINTS_RANGE) || !isWithin(configuration.minutes, MINUTES_RANGE)) {
    return 'contest_configuration_not_available'
  }
  if (!isCourseAvailable(course) || !isCompositionAvailable(composition)) {
    return 'contest_configuration_not_available'
  }
  return null
}
