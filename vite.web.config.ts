import { copyFileSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * Version web installable (PWA) de Concors, publiée sur GitHub Pages.
 * Même interface et même moteur que l'application de bureau ; src/web remplace le preload d'Electron.
 * Le logiciel est compilé dans out/web/app et s'ouvre à l'adresse /app/ ; la racine y mène.
 * Adresse : concors.pedtanca.fr. Le dépôt pedtanca-site reprend aussi out/web/app (npm run build:pwa) pour
 * www.pedtanca.fr/app/, l'ancienne adresse, qui remet ses concours à la nouvelle puis y mène (src/web/moving.ts) :
 * ne changer ni ce dossier ni ce script. Les chemins sont relatifs, pour marcher sous tout préfixe.
 */
const version: string = JSON.parse(readFileSync(resolve(import.meta.dirname, 'package.json'), 'utf8')).version

/** version.json : lu par une ancienne version pour annoncer le numéro de la nouvelle. */
function versionFile(): Plugin {
  return {
    name: 'pedtanca-version-file',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version }) })
    }
  }
}

/** VITE_API_URL : la page n'a le droit d'appeler que l'API indiquée dans sa règle de sécurité (CSP). */
function apiAddress(): Plugin {
  let address: string | undefined
  return {
    name: 'pedtanca-api-address',
    configResolved(config) {
      address = config.env.VITE_API_URL
    },
    transformIndexHtml: (html) => (address ? html.replaceAll('https://api.pedtanca.fr', address) : html)
  }
}

/** Page de la racine, qui mène à /app/. En aperçu, /app mène à /app/ comme sur GitHub Pages. */
function rootPage(): Plugin {
  return {
    name: 'pedtanca-root-page',
    closeBundle() {
      copyFileSync(
        resolve(import.meta.dirname, 'src/web/racine/index.html'),
        resolve(import.meta.dirname, 'out/web/index.html')
      )
    },
    configurePreviewServer(server) {
      server.middlewares.use((request, response, next) => {
        const [path, search] = (request.url ?? '').split('?')
        if (path !== '/app') return next()
        response.writeHead(301, { Location: '/app/' + (search ? `?${search}` : '') })
        response.end()
      })
    }
  }
}

export default defineConfig({
  root: resolve(import.meta.dirname, 'src/web'),
  envDir: import.meta.dirname,
  base: './',
  // Une adresse inconnue répond 404, comme sur GitHub Pages.
  appType: 'mpa',
  define: { __APP_VERSION__: JSON.stringify(version) },
  resolve: {
    alias: {
      '@engine': resolve(import.meta.dirname, 'src/engine'),
      '@shared': resolve(import.meta.dirname, 'src/shared'),
      '@renderer': resolve(import.meta.dirname, 'src/renderer/src')
    }
  },
  server: { fs: { allow: [import.meta.dirname] } },
  build: {
    outDir: resolve(import.meta.dirname, 'out/web/app'),
    emptyOutDir: true
  },
  plugins: [
    react(),
    versionFile(),
    rootPage(),
    apiAddress(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        id: './',
        name: 'Concors',
        short_name: 'Concors',
        description: 'Logiciel de concours de pétanque pour les inscriptions, le tirage des parties, les scores et le classement.',
        lang: 'fr',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#FFFFFF',
        theme_color: '#1B1D21',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        // Tout ce qu'il faut pour fonctionner sans internet, polices comprises.
        globPatterns: ['**/*.{html,js,css,png,svg,ico,woff2,webmanifest}'],
        // version.json reste toujours lu sur le réseau.
        globIgnores: ['version.json'],
        cleanupOutdatedCaches: true
      }
    })
  ]
})
