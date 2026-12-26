import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

const SHOTS = process.env.PM_SCREENSHOTS
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `rappels-${name}.png`) })
}
const START = Date.UTC(2026, 11, 1, 9)
const day = (count: number) => new Date(START + count * 24 * 60 * 60 * 1000)

test.use({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' })

/** Un vrai concours terminé, enregistré le premier jour. */
async function finishedContest(page: Page): Promise<void> {
  await page.evaluate(`(async () => {
    const { value } = await window.pm.createContest('Challenge Martin', {
      discipline: 'PETANQUE', course: 'FRAMING_NO_LIMIT', composition: 'SELECTION', formation: 'ONE_ON_ONE'
    })
    for (const name of ['Anna', 'Bruno', 'Chloé', 'Denis']) await window.pm.dispatch(value.id, { type: 'addTeam', players: [name] })
    await window.pm.dispatch(value.id, { type: 'start', seed: 1 })
    await window.pm.dispatch(value.id, { type: 'finish' })
  })()`)
}

test('première ouverture : connexion proposée, puis rappels rares à l’accueil', async ({ page, context }) => {
  await page.clock.install({ time: day(0) })
  await context.route(/^https:\/\//, (route) => route.fulfill({ contentType: 'text/html', body: '<title>Page ouverte</title>' }))
  await page.addInitScript(() => localStorage.setItem('pedtanca:analytics', 'denied'))
  await page.goto('./app/')

  // Bienvenue : se connecter est proposé, à côté de « Commencer ».
  const welcome = page.getByRole('dialog', { name: 'Bienvenue !' })
  await expect(welcome.getByRole('button', { name: 'Commencer' })).toBeVisible()
  await shot(page, '1-bienvenue')
  await welcome.getByRole('button', { name: 'Se connecter' }).click()
  await expect(welcome).toHaveCount(0)
  await expect(page.getByLabel('Adresse e-mail')).toBeFocused()

  await finishedContest(page)
  const open = async (count: number) => {
    await page.clock.setSystemTime(day(count))
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Bonjour !' })).toBeVisible()
    await page.clock.runFor(3_000)
  }
  const dialog = page.getByRole('dialog')
  await open(1)
  await expect(dialog).toHaveCount(0)

  await open(3)
  await expect(dialog).toContainText('Saviez-vous que vos concours peuvent vous suivre ?')
  await shot(page, '2-compte')
  await dialog.getByRole('button', { name: 'Pas maintenant' }).click()
  await expect(dialog).toHaveCount(0)
  await open(4)
  await expect(dialog).toHaveCount(0)

  await open(12)
  await expect(dialog).toContainText('Concors vous plaît ?')
  await shot(page, '3-partage')
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate('document.documentElement.scrollWidth - innerWidth')).toBeLessThanOrEqual(0)
  await shot(page, '4-partage-telephone')
  await page.setViewportSize({ width: 1440, height: 900 })
  const popup = context.waitForEvent('page')
  await dialog.getByRole('button', { name: 'Facebook' }).click()
  const shared = new URL((await popup).url())
  expect(shared.origin + shared.pathname).toBe('https://www.facebook.com/sharer/sharer.php')
  expect(shared.searchParams.get('u')).toBe('https://www.pedtanca.fr/concors/')
  // Partagé : on ne le demande plus. Le compte, lui, revient un mois après.
  await open(35)
  await expect(dialog).toContainText('Saviez-vous')
  await dialog.getByRole('button', { name: 'Me connecter ou créer un compte' }).click()
  await expect(page.getByRole('region', { name: 'Mon compte' })).toBeVisible()
  await open(50)
  await expect(dialog).toHaveCount(0)
})

test('Paramètres : partager, et signaler un problème sur le site dans un nouvel onglet', async ({ page, context }) => {
  await context.route(/^https:\/\//, (route) => route.fulfill({ contentType: 'text/html', body: '<title>Page ouverte</title>' }))
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.addInitScript(() => {
    localStorage.setItem('pedtanca:analytics', 'denied')
    localStorage.setItem('pedtanca:welcome-seen', '1')
  })
  await page.goto('./app/')
  await page.getByRole('button', { name: 'Paramètres' }).click()
  await expect(page.locator('.settings h2')).toHaveText(['Mon compte', 'Confidentialité', 'À propos de Concors'])
  await shot(page, '5-parametres')
  await page.getByRole('button', { name: 'Partager', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Copier le lien' }).click()
  await expect(page.getByRole('dialog')).toContainText('Le lien est copié')
  expect(await page.evaluate('navigator.clipboard.readText()')).toBe('https://www.pedtanca.fr/concors/')
  await page.getByRole('dialog').getByRole('button').first().click()

  await finishedContest(page)
  await page.locator('.contest-pane-open').click()
  const popup = context.waitForEvent('page')
  await page.getByRole('button', { name: 'Un problème ? Une idée ?' }).click()
  const report = new URL((await popup).url())
  expect(report.origin + report.pathname).toBe('https://www.pedtanca.fr/signaler/')
  expect(report.searchParams.get('appareil')).toMatch(/navigateur \S+, écran 1440 × 900$/)
  expect(report.searchParams.get('concours')).toMatch(/^Tête-à-tête, .+, 4 équipes, /)
  // Aucun nom de concours ni de joueur dans l'adresse.
  expect(decodeURIComponent(report.href)).not.toMatch(/Martin|Anna|Bruno|Chloé|Denis/)
  // Concors reste ouvert à côté.
  await expect(page.locator('.contest-pane')).toHaveCount(1)
})
