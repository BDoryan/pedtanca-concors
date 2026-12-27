import { join } from 'node:path'
import { devices, expect, test, type BrowserContext, type Page } from '@playwright/test'
import { FakeCloudApi } from '../cloud-api'
import { addPlayer, create, open, serve, signIn } from './outils'

const SHOTS = process.env.PM_SCREENSHOTS
const shot = async (page: Page, name: string, fullPage = false) => {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `suivi-${name}.png`), fullPage })
}

// Chromium complet : la version réduite, prise par défaut, n'affiche pas les notifications.
test.use({ channel: 'chromium', viewport: { width: 1440, height: 900 } })

/** Le navigateur des essais n'a pas de serveur de notifications : on simule l'abonnement, pas le reste. */
async function fakePush(phone: BrowserContext): Promise<void> {
  await phone.addInitScript(`{
    let current = null
    const endpoint = 'https://fcm.googleapis.com/fcm/send/essai'
    PushManager.prototype.getSubscription = async () => current
    PushManager.prototype.subscribe = async () => (current = { endpoint, toJSON: () => ({ endpoint, keys: {} }) })
  }`)
}

test('QR code : activé par l’organisateur connecté, suivi en direct sur un téléphone, notifications, arrêt', async ({ browser }) => {
  const api = new FakeCloudApi()
  api.pushKey = 'BAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8gISIjJCUmJygpKissLS4vMDEyMzQ1Njc4OTo7PD0-P0A'
  const club = await browser.newContext()
  const phone = await browser.newContext({ ...devices['Pixel 7'], permissions: ['notifications'] })
  try {
    await serve(club, api)
    await serve(phone, api)
    await fakePush(phone)
    const a = await open(club)
    await create(a, 'Concours du club')
    for (const name of ['Anna Roux', 'Bruno Petit', 'Chloé Blanc', 'Denis Faure']) await addPlayer(a, name)

    // Sans compte : on explique, et on mène à la connexion.
    const button = a.getByRole('button', { name: 'Suivi sur téléphone' })
    await button.click()
    await expect(a.getByRole('dialog')).toContainText('connectez-vous à un compte PedTanca')
    await shot(a, '1-sans-compte')
    await a.getByRole('dialog').getByRole('button', { name: 'Se connecter' }).click()
    await signIn(a)
    await a.locator('.contest-pane-open').click()

    await button.click()
    const dialog = a.getByRole('dialog', { name: 'Suivi sur téléphone' })
    await expect(dialog.getByRole('button', { name: 'Numéros seulement' })).toHaveAttribute('aria-pressed', 'true')
    await shot(a, '2-activer')
    expect(api.follows.size).toBe(0)
    await dialog.getByRole('button', { name: 'Activer le suivi' }).click()
    await expect(dialog.getByRole('img', { name: 'QR code du suivi sur téléphone' })).toBeVisible()
    await shot(a, '3-qr-code')
    const { code } = [...api.follows.values()][0]!
    const [sheet] = await Promise.all([club.waitForEvent('page'), dialog.getByRole('button', { name: "Imprimer l'affiche" }).click()])
    await expect(sheet.locator('.sheet-follow .qr-code')).toBeVisible()
    await shot(sheet, '4-affiche', true)
    await sheet.close()
    await dialog.getByRole('button', { name: 'Fermer' }).click()

    // Le joueur scanne : aucun compte, aucune statistique, aucun nom.
    const requests: string[] = []
    const b = await phone.newPage()
    b.on('request', (request) => requests.push(new URL(request.url()).host))
    await b.goto(`./suivre/?c=${code}`)
    await expect(b.getByRole('heading', { name: 'Concours du club' })).toBeVisible()
    await b.getByRole('button', { name: 'Choisir une équipe' }).click()
    await expect(b.locator('.viewer-choices li')).toHaveCount(4)
    await b.getByLabel('Numéro ou nom').fill('2')
    await b.getByRole('button', { name: 'Équipe n°2' }).click()
    await shot(b, '5-choisir')
    await b.getByRole('button', { name: "C'est bon" }).click()
    await expect(b.locator('.viewer-mine')).toContainText("Le concours n'a pas encore commencé")
    await expect(b).toHaveURL(/e=2/)

    await b.getByRole('button', { name: 'Activer les notifications' }).click()
    await expect(b.getByRole('heading', { name: 'Notifications activées' })).toBeVisible()
    expect([...api.subscriptions.values()]).toEqual([[2]])

    // Tirage : la page suit.
    await a.getByRole('button', { name: 'Démarrer le concours' }).click()
    const warning = a.getByRole('dialog').getByRole('button', { name: 'Continuer' })
    await warning.click({ timeout: 2_000 }).catch(() => undefined)
    await expect.poll(() => [...api.follows.values()][0]!.annonces.length).toBe(4)
    const refresh = () => b.evaluate("window.dispatchEvent(new Event('online'))")
    await refresh()
    await expect(b.locator('.viewer-mine')).toContainText('À vous de jouer')
    await expect(b.locator('.viewer-mine')).toContainText('Tour numéro 1, contre Équipe n°')
    await expect(b.locator('.viewer-party')).toHaveCount(2)
    await expect(b.locator('.viewer-party').first()).toContainText('Suivi')
    await expect(b.locator('body')).not.toContainText(/Anna|Bruno|Chloé|Denis/)
    await shot(b, '6-page', true)

    // Notification reçue : affichée, même texte que la page.
    const cdp = await phone.newCDPSession(b)
    const registrations: { registrationId: string; scopeURL: string }[] = []
    cdp.on('ServiceWorker.workerRegistrationUpdated', (event) => registrations.push(...event.registrations))
    await cdp.send('ServiceWorker.enable')
    await expect.poll(() => registrations.some(({ scopeURL }) => scopeURL.endsWith('/suivre/'))).toBe(true)
    const { registrationId, scopeURL } = registrations.find((entry) => entry.scopeURL.endsWith('/suivre/'))!
    const announcement = [...api.follows.values()][0]!.annonces.find(({ equipe }) => equipe === 2)!
    await cdp.send('ServiceWorker.deliverPushMessage', { origin: new URL(scopeURL).origin, registrationId, data: JSON.stringify({ code, ...announcement }) })
    const shown = () => b.evaluate('navigator.serviceWorker.ready.then((sw) => sw.getNotifications()).then((all) => all.map(({ title, body, tag }) => ({ title, body, tag })))')
    await expect.poll(shown).toEqual([{ title: 'Équipe n°2 : À vous de jouer', body: announcement.texte, tag: `${code}-2` }])

    // Avec les noms : même adresse, l'organisateur l'a voulu.
    await button.click()
    await dialog.getByRole('button', { name: 'Avec les noms' }).click()
    await expect(dialog).toContainText('Prévenez les joueurs.')
    await expect.poll(() => [...api.follows.values()][0]!.vue?.name).toBe('Concours du club')
    await dialog.getByRole('button', { name: 'Fermer' }).click()
    await refresh()
    await expect(b.locator('.viewer-party').first()).toContainText(/Anna Roux|Bruno Petit/)
    await b.getByRole('button', { name: 'Classement' }).click()
    await expect(b.locator('.viewer-ranking li')).toHaveCount(4)
    await shot(b, '7-classement', true)

    // Coupure : dit clairement, sans vider la page.
    api.down = (call) => call.includes('/suivre/')
    await refresh()
    await expect(b.getByRole('status')).toContainText('Pas de connexion.')
    await expect(b.locator('.viewer-ranking li')).toHaveCount(4)
    await shot(b, '8-coupure')
    api.down = () => false

    await b.reload()
    await expect(b.getByRole('heading', { name: 'Notifications activées' })).toHaveCount(0) // abonnement simulé, perdu au rechargement
    await expect(b.locator('.viewer-mine')).toContainText('Équipe n°2')

    // Arrêt.
    await button.click()
    await dialog.getByRole('button', { name: 'Arrêter le suivi' }).click()
    await a.getByRole('dialog', { name: 'Arrêter le suivi ?' }).getByRole('button', { name: 'Oui' }).click()
    await expect(dialog.getByRole('button', { name: 'Activer le suivi' })).toBeVisible()
    await refresh()
    await expect(b.getByRole('heading', { name: 'Ce suivi est arrêté' })).toBeVisible()
    expect([...new Set(requests)].sort()).toEqual(['127.0.0.1:4173', 'api.pedtanca.fr'])
  } finally {
    await club.close()
    await phone.close()
  }
})

test('page de suivi : sans code, et sur iPhone', async ({ browser }) => {
  const api = new FakeCloudApi()
  api.pushKey = 'BA'
  const phone = await browser.newContext({ ...devices['Pixel 7'], userAgent: devices['iPhone 15'].userAgent })
  try {
    await serve(phone, api)
    await phone.addInitScript('delete window.PushManager')
    const page = await phone.newPage()
    await page.goto('./suivre/')
    await expect(page.getByRole('heading', { name: 'Scannez le QR code du concours' })).toBeVisible()
    await page.goto('./suivre/?c=INCONNU')
    await expect(page.getByRole('heading', { name: 'Ce suivi est arrêté' })).toBeVisible()

    api.follows.set('u-club/x', {
      code: 'CODE22222229',
      noms: true,
      revision: 1,
      annonces: [],
      vue: {
        format: 'petanquemanager/contest', version: 2, id: 'x', name: 'Concours du dimanche', createdAt: '2026-12-27T14:00:00Z', updatedAt: '2026-12-27T14:30:00Z',
        configuration: { discipline: 'PETANQUE', course: 'FRAMING_NO_LIMIT', composition: 'SELECTION', formation: 'DOUBLETS' },
        actions: [
          ...[1, 2, 3, 4, 5].map((id) => ({ type: 'addTeam' as const, players: [`Anna Roux-Delacroix ${id}`, `Bruno Petit ${id}`] })),
          { type: 'setTerrains', count: 1 },
          { type: 'start', seed: 3 }
        ],
        redo: []
      }
    })
    // Ouverte depuis l'écran d'accueil : l'équipe vient de l'adresse.
    await page.goto('./suivre/?c=code22222229&e=3')
    await expect(page.locator('.viewer-mine')).toContainText('Équipe n°3')
    await expect(page.getByRole('heading', { name: 'Pour être prévenu sur iPhone' })).toBeVisible()
    const overflow = await page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
    expect(overflow).toBe(0)
    await shot(page, '9-iphone', true)
  } finally {
    await phone.close()
  }
})
