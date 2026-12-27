/*
 * Notifications du suivi sur téléphone, et rien d'autre : la page n'est pas gardée hors ligne.
 * Installé seulement quand la personne active les notifications. Séparé du service worker de Concors (/app/sw.js).
 */
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

const pages = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true })
const follows = (client, code) => {
  const url = new URL(client.url)
  return url.href.startsWith(self.registration.scope) && url.searchParams.get('c') === code
}

self.addEventListener('push', (event) => {
  const { code, equipe, titre, texte } = event.data.json()
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(titre, {
        body: texte,
        icon: '../app/icon-192.png',
        // La nouvelle annonce d'une équipe remplace la précédente, avec le son.
        tag: `${code}-${equipe}`,
        renotify: true,
        lang: 'fr',
        data: { code }
      }),
      // La page ouverte se met à jour tout de suite.
      pages().then((clients) => clients.forEach((client) => client.postMessage('nouveau')))
    ])
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const { code } = event.notification.data
  event.waitUntil(
    pages().then((clients) => {
      const open = clients.find((client) => follows(client, code))
      return open ? open.focus() : self.clients.openWindow(`./?c=${code}`)
    })
  )
})
