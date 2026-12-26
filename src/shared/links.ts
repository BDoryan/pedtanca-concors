/** Liens fixes : seules ces adresses peuvent être ouvertes depuis l'interface. */
export const LINKS = {
  repository: 'https://github.com/BDoryan/pedtanca-concors',
  pedtanca: 'https://www.pedtanca.fr/',
  signUp: 'https://www.pedtanca.fr/inscription/',
  forgottenPassword: 'https://www.pedtanca.fr/mot-de-passe-oublie/',
  account: 'https://www.pedtanca.fr/compte/'
} as const

export type LinkTarget = keyof typeof LINKS
