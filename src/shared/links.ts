import { t } from './i18n'

/** Page à faire connaître : elle présente Concors, avec une image pour les réseaux. */
export const SHARED_PAGE = 'https://www.pedtanca.fr/concors/'
const page = encodeURIComponent(SHARED_PAGE)
const text = encodeURIComponent(t('share_text'))

/** Liens fixes : seules ces adresses peuvent être ouvertes depuis l'interface. */
export const LINKS = {
  repository: 'https://github.com/BDoryan/pedtanca-concors',
  pedtanca: 'https://www.pedtanca.fr/',
  signUp: 'https://www.pedtanca.fr/inscription/',
  forgottenPassword: 'https://www.pedtanca.fr/mot-de-passe-oublie/',
  account: 'https://www.pedtanca.fr/compte/',
  shareFacebook: `https://www.facebook.com/sharer/sharer.php?u=${page}`,
  shareWhatsapp: `https://wa.me/?text=${text}%20${page}`,
  shareEmail: `mailto:?subject=${encodeURIComponent(t('share_subject'))}&body=${text}%0A%0A${page}`
} as const

export type LinkTarget = keyof typeof LINKS
