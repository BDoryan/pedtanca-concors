import { join } from 'node:path'
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { FakeCloudApi } from '../cloud-api'

const SHOTS = process.env.PM_SCREENSHOTS
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `compte-${name}.png`) })
}

/** Répond à la place de https://api.pedtanca.fr, contrôle d'origine (CORS) compris. */
async function serve(context: BrowserContext, api: FakeCloudApi): Promise<void> {
  await context.route('https://api.pedtanca.fr/**', async (route) => {
    const request = route.request()
    const headers = FakeCloudApi.headers(request.headers().origin)
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    const url = new URL(request.url())
    const body = FakeCloudApi.body(request.postDataBuffer(), request.headers()['content-encoding'])
    const { status, data } = api.handle(request.method(), url.pathname + url.search, body)
    if (status === 0) return route.abort('internetdisconnected')
    return route.fulfill({ status, headers, json: data })
  })
}

async function open(context: BrowserContext): Promise<Page> {
  await context.addInitScript(() => {
    localStorage.setItem('pedtanca:analytics', 'denied')
    localStorage.setItem('pedtanca:welcome-seen', '1')
  })
  const page = await context.newPage()
  await page.goto('./app/')
  return page
}

async function create(page: Page, name: string): Promise<void> {
  await page.locator('.sidebar').getByRole('button', { name: 'Créer un concours' }).click()
  await page.getByLabel('Nom du concours').fill(name)
  const next = page.getByRole('button', { name: 'Suivant' })
  for (let i = 0; i < 3; i++) await next.click()
  await page.locator('.big-choice', { hasText: 'Tête-à-tête' }).click()
  await next.click()
  await next.click()
  await page.getByRole('button', { name: 'Créer le concours' }).click()
  await expect(page.getByLabel('Joueur n°1')).toBeVisible()
}

async function addPlayer(page: Page, name: string): Promise<void> {
  await page.getByLabel('Joueur n°1').fill(name)
  await page.getByLabel('Joueur n°1').press('Enter')
  await page.getByRole('dialog').getByRole('button', { name: "D'accord" }).click()
}

const account = (page: Page) => page.getByRole('region', { name: 'Mon compte' })
async function signIn(page: Page, password = 'une-boule-pres-du-but'): Promise<void> {
  await account(page).getByLabel('Adresse e-mail').fill('club@exemple.fr')
  await account(page).getByLabel('Mot de passe', { exact: true }).fill(password)
  await account(page).getByRole('button', { name: 'Se connecter' }).click()
}

test.use({ viewport: { width: 1440, height: 900 } })

test('compte facultatif : copie en ligne, second appareil, coupure, double version et déconnexion', async ({ browser }) => {
  const api = new FakeCloudApi()
  const [club, home] = [await browser.newContext(), await browser.newContext()]
  try {
    await serve(club, api)
    await serve(home, api)

    // Sans compte : tout marche, et rien ne part.
    const a = await open(club)
    await create(a, 'Concours du club')
    await addPlayer(a, 'Anna Roux')
    await a.waitForTimeout(2_500)
    expect(api.calls).toEqual([])

    const sidebar = a.locator('.sidebar')
    await sidebar.getByRole('button', { name: 'Se connecter' }).click()
    await expect(account(a)).toContainText('Gratuit et facultatif')
    await shot(a, '1-connexion')
    await signIn(a, 'mauvais-mot-de-passe')
    await expect(account(a).getByRole('alert')).toHaveText("L'adresse ou le mot de passe ne correspond pas.")
    await signIn(a)
    await expect(account(a)).toContainText('club@exemple.fr')
    await expect(account(a).getByRole('status')).toContainText('Vos concours sont enregistrés en ligne.')
    // Connecté : le menu dit avec quel compte, et ne propose plus de se connecter.
    const me = sidebar.getByRole('button', { name: 'Connecté en tant que Camille Robert. Enregistré en ligne' })
    await expect(me).toContainText('Camille Robert')
    await expect(a.getByRole('button', { name: 'Se connecter' })).toHaveCount(0)
    await me.click()
    await expect(a.getByRole('heading', { name: 'Paramètres' })).toBeFocused()
    await shot(a, '2-connecte')
    expect(api.stored()).toHaveLength(1)
    // Ni le mot de passe ni la connexion ne restent dans la page.
    expect(await a.evaluate(() => JSON.stringify(localStorage))).not.toContain('boule')

    // Second appareil : le concours arrive tout seul.
    api.session = null
    const b = await open(home)
    await b.locator('.sidebar').getByRole('button', { name: 'Se connecter' }).click()
    await signIn(b)
    await expect(b.locator('.contest-pane')).toHaveText(/Concours du club/)

    // Sans internet, la saisie continue ; elle part au retour.
    api.down = () => true
    await a.locator('.contest-pane-open').click()
    await addPlayer(a, 'Bruno Petit')
    await expect(sidebar.getByRole('button', { name: 'Hors connexion' })).toBeVisible()
    await shot(a, '3-hors-connexion')

    // Pendant ce temps, l'autre appareil a changé le même concours : les deux versions sont gardées.
    await b.locator('.contest-pane-open').click()
    api.down = () => false
    await addPlayer(b, 'Chloé Blanc')
    await expect.poll(() => api.stored()[0]!.actions.length).toBe(2)
    await a.evaluate('void window.dispatchEvent(new Event("online"))')
    const notice = a.getByRole('dialog', { name: 'Un concours a changé sur deux appareils' })
    await expect(notice).toContainText('Concours du club (autre appareil)')
    await shot(a, '4-deux-versions')
    await notice.getByRole('button', { name: "D'accord" }).click()
    await expect(a.locator('.contest-pane')).toHaveCount(2)
    await expect(a.locator('.dashboard-content')).toContainText('Bruno Petit')
    await expect(sidebar.getByRole('button', { name: 'Enregistré en ligne' })).toBeVisible()

    // Suppression : elle prévient, puis vaut pour le compte.
    await a.getByRole('button', { name: 'Supprimer « Concours du club (autre appareil) »' }).click()
    await expect(a.getByRole('dialog')).toContainText('Il sera aussi supprimé de votre compte et de vos autres appareils.')
    await a.getByRole('dialog').getByRole('button', { name: 'Oui' }).click()
    await expect.poll(() => api.stored().length).toBe(1)

    // Déconnexion : le concours reste ici, et plus rien ne part.
    await sidebar.getByRole('button', { name: 'Paramètres' }).click()
    await account(a).getByRole('button', { name: 'Se déconnecter' }).click()
    await a.getByRole('dialog').getByRole('button', { name: 'Oui' }).click()
    await expect(account(a).getByLabel('Adresse e-mail')).toBeVisible()
    await expect(a.locator('.contest-pane')).toHaveCount(1)
    api.calls.length = 0
    await a.locator('.contest-pane-open').click()
    await addPlayer(a, 'Denis Faure')
    await a.waitForTimeout(2_500)
    expect(api.calls).toEqual([])

    await a.setViewportSize({ width: 390, height: 844 })
    await a.getByRole('button', { name: 'Menu' }).click()
    await sidebar.getByRole('button', { name: 'Se connecter' }).click()
    await expect(account(a)).toBeVisible()
    expect(await a.evaluate('document.documentElement.scrollWidth - innerWidth')).toBeLessThanOrEqual(0)
    await a.waitForTimeout(400)
    await shot(a, '5-telephone')
  } finally {
    await club.close()
    await home.close()
  }
})

test('déjà connecté sur le site : proposé, jamais imposé', async ({ context }) => {
  const api = new FakeCloudApi()
  api.session = 'club@exemple.fr'
  await serve(context, api)
  const page = await open(context)
  await create(page, 'Concours du club')
  await page.locator('.sidebar').getByRole('button', { name: 'Se connecter' }).click()
  await expect(account(page)).toContainText('club@exemple.fr')
  expect(api.stored()).toEqual([])
  // Un compte est déjà là : inutile de proposer d'en créer un. La page occupe toute la largeur.
  await expect(account(page).getByRole('button', { name: 'Créer un compte' })).toHaveCount(0)
  const [card, content] = [(await account(page).boundingBox())!, (await page.locator('.dashboard-content').boundingBox())!]
  expect(content.x + content.width - (card.x + card.width)).toBeLessThanOrEqual(card.x - content.x + 20)
  await shot(page, '6-deja-connecte')
  await account(page).getByRole('button', { name: 'Utiliser ce compte' }).click()
  await expect(account(page).getByRole('status')).toContainText('Vos concours sont enregistrés en ligne.')
  expect(api.stored()).toHaveLength(1)
})
