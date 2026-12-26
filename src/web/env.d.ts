/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  /** API locale, pour travailler sur le compte (voir pedtanca-api). Sans valeur : https://api.pedtanca.fr. */
  readonly VITE_API_URL?: string
}

