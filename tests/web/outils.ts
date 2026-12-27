import { expect, type BrowserContext, type Page } from '@playwright/test'
import { FakeCloudApi } from '../cloud-api'

/** Répond à la place de https://api.pedtanca.fr, contrôle d'origine (CORS) compris. */
export async function serve(context: BrowserContext, api: FakeCloudApi, offline = () => false): Promise<void> {
  await context.route('https://api.pedtanca.fr/**', async (route) => {
    if (offline()) return route.abort('internetdisconnected')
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

export async function open(context: BrowserContext): Promise<Page> {
  await context.addInitScript(() => {
    localStorage.setItem('pedtanca:analytics', 'denied')
    localStorage.setItem('pedtanca:welcome-seen', '1')
  })
  const page = await context.newPage()
  await page.goto('./app/')
  return page
}

export async function create(page: Page, name: string): Promise<void> {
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

export async function addPlayer(page: Page, name: string): Promise<void> {
  await page.getByLabel('Joueur n°1').fill(name)
  await page.getByLabel('Joueur n°1').press('Enter')
  await page.getByRole('dialog').getByRole('button', { name: "D'accord" }).click()
}

export const account = (page: Page) => page.getByRole('region', { name: 'Mon compte' })
export async function signIn(page: Page, password = 'une-boule-pres-du-but', email = 'club@exemple.fr'): Promise<void> {
  await account(page).getByLabel('Adresse e-mail').fill(email)
  await account(page).getByLabel('Mot de passe', { exact: true }).fill(password)
  await account(page).getByRole('button', { name: 'Se connecter' }).click()
}
