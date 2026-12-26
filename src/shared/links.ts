/** Liens fixes du pied de la barre latérale : seules ces adresses peuvent être ouvertes depuis l'interface. */
export const LINKS = {
  repository: 'https://github.com/BDoryan/pedtanca-concors',
  pedtanca: 'https://www.pedtanca.fr/'
} as const

export type LinkTarget = keyof typeof LINKS
