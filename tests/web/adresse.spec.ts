import { expect, test, type BrowserContext, type Page } from '@playwright/test'

/** L'ancienne adresse (www.pedtanca.fr/app/) remet ses concours à la nouvelle, puis y mène. */
const FIRST = 'https://www.pedtanca.fr/app/'
const PREVIOUS = 'https://concors.pedtanca.fr/app/'
const NEW = 'https://marca.pedtanca.fr/app/'

/** Les trois adresses servent la version compilée, avec une panne simulée si nécessaire. */
async function serve(context: BrowserContext, state: { blocked?: string }): Promise<void> {
  // Refusé tout de suite, au lieu d'attendre un service worker bloqué.
  await context.addInitScript('navigator.serviceWorker.register = () => Promise.reject(new Error("bloqué"))')
  await context.route(/^https:\/\/(www|concors|marca)\.pedtanca\.fr\//, async (route) => {
    const url = new URL(route.request().url())
    if (url.hostname === state.blocked) return route.abort('connectionrefused')
    const response = await route.fetch({ url: `http://127.0.0.1:4173${url.pathname}` })
    return route.fulfill({ response })
  })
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

// Le service worker de ces fausses adresses irait chercher les vrais sites.
test.use({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' })

test.afterEach(({ context }) => context.unrouteAll({ behavior: 'ignoreErrors' }))

for (const old of [FIRST, PREVIOUS]) {
  test(`ancienne adresse ${new URL(old).hostname} : les concours et les réglages suivent, rien n’est écrasé`, async ({ page, context }) => {
    test.slow()
    const state: { blocked?: string } = { blocked: new URL(old === FIRST ? PREVIOUS : NEW).hostname }
    await serve(context, state)

    // Nouvelle adresse injoignable : le logiciel s'ouvre sur place, comme avant.
    await page.goto(old)
    const welcome = page.getByRole('dialog', { name: 'Bienvenue !' })
    await expect(welcome).toBeVisible({ timeout: 30_000 })
    await expect(page).toHaveURL(old)
    await welcome.getByRole('button', { name: 'Commencer' }).click()
    await page.getByRole('region', { name: 'Aidez-nous à améliorer Marca' }).getByRole('button', { name: 'Refuser' }).click()
    await create(page, 'Concours de novembre')

    // Elle répond : on y arrive avec le concours et les choix déjà faits.
    state.blocked = undefined
    await page.goto(old)
    await expect(page).toHaveURL(NEW, { timeout: 40_000 })
    await expect(page.locator('.contest-pane')).toHaveText(/Concours de novembre/)
    await expect(welcome).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Aidez-nous à améliorer Marca' })).toHaveCount(0)

    // Supprimé à la nouvelle adresse, il ne revient pas en repassant par l'ancienne.
    await create(page, 'Concours de décembre')
    await page.getByRole('button', { name: 'Supprimer « Concours de novembre »' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Oui' }).click()
    await expect(page.locator('.contest-pane')).toHaveCount(1)
    await page.goto(old)
    await expect(page).toHaveURL(NEW, { timeout: 40_000 })
    await expect(page.locator('.contest-pane')).toHaveText(/Concours de décembre/)
  })
}

test('un autre site ne peut ni remettre ni lire de concours', async ({ page, context }) => {
  await serve(context, {})
  await context.route('https://ailleurs.example/', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<iframe src="${NEW}#/reception"></iframe><script>
        window.messages = []
        addEventListener('message', (event) => messages.push(event.data))
        setInterval(() => document.querySelector('iframe').contentWindow.postMessage(
          { type: 'contests', contests: [], preferences: { 'pedtanca:sidebar': 'collapsed' } }, '*'), 200)
      </script>`
    })
  )
  await page.goto('https://ailleurs.example/')
  await page.waitForTimeout(3_000)
  expect(await page.evaluate('window.messages')).toEqual([])
  await page.goto(NEW)
  expect(await page.evaluate(() => localStorage.getItem('pedtanca:sidebar'))).toBeNull()
})
