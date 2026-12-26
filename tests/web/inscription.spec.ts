import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

const SHOTS = process.env.PM_SCREENSHOTS
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `inscription-${name}.png`) })
}

/** Crée un concours en doublette, avec les réglages habituels. */
async function create(page: Page, name: string) {
  await page.locator('.sidebar').getByRole('button', { name: 'Créer un concours' }).click()
  await page.getByLabel('Nom du concours').fill(name)
  const next = page.getByRole('button', { name: 'Suivant' })
  for (let i = 0; i < 3; i++) await next.click()
  await page.locator('.big-choice', { hasText: 'Doublette' }).click()
  await next.click()
  await next.click()
  await page.getByRole('button', { name: 'Créer le concours' }).click()
}

test('noms des anciens concours, et durée limite changée pendant le concours', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-26T14:00:00') })
  await page.addInitScript(() => localStorage.setItem('pedtanca:analytics', 'denied'))
  await page.goto('./app/')
  await page.getByRole('dialog', { name: 'Bienvenue !' }).getByRole('button', { name: 'Commencer' }).click()
  const [first, second] = [page.getByLabel('Joueur n°1'), page.getByLabel('Joueur n°2')]
  const names = page.getByRole('option')
  const okay = page.getByRole('dialog').getByRole('button', { name: "D'accord" })

  await create(page, 'Concours de novembre')
  await first.fill('Élodie Martin')
  await expect(names).toHaveCount(0)
  await second.fill('Marc Petit')
  await second.press('Enter')
  await okay.click()

  // Au concours suivant, les premières lettres suffisent, sans accent.
  await create(page, 'Concours de décembre')
  await first.pressSequentially('elo')
  await expect(names).toHaveText(['Élodie Martin'])
  await names.first().click()
  await expect(first).toHaveValue('Élodie Martin')
  await expect(names).toHaveCount(0)
  // Au clavier : flèche puis Entrée choisit le nom, sans inscrire l'équipe. Une joueuse déjà mise n'est plus proposée.
  await second.pressSequentially('mar')
  await expect(names).toHaveText(['Marc Petit'])
  await shot(page, '1-noms')
  await second.press('ArrowDown')
  await second.press('Enter')
  await expect(second).toHaveValue('Marc Petit')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await second.press('Enter')
  await okay.click()
  await expect(page.locator('.team-row')).toHaveCount(1)
  await first.pressSequentially('mar')
  await expect(names).toHaveCount(0)
  await first.fill('')

  await page.getByRole('button', { name: "Effectuer une simulation d'équipe" }).click()
  await page.getByLabel('Définir la quantité').fill('7')
  await shot(page, '2-simulation')
  await page.getByRole('dialog').getByRole('button', { name: 'Continuer' }).click()
  await page.getByRole('button', { name: 'Démarrer le concours' }).click()

  // La durée limite s'ajoute en cours de route : le temps déjà joué compte.
  await page.getByRole('group', { name: 'Affichage' }).getByRole('button', { name: 'Participants', exact: true }).click()
  await page.clock.runFor('10:00')
  const limit = page.getByRole('button', { name: /Durée limite/ })
  await expect(limit).toContainText('–')
  await limit.click()
  const dialog = page.getByRole('dialog', { name: 'Durée des parties' })
  await dialog.getByText('Autre').click()
  await dialog.getByRole('spinbutton').fill('500')
  await dialog.getByRole('button', { name: 'Valider' }).click()
  await expect(dialog).toBeVisible()
  await dialog.getByRole('spinbutton').fill('50')
  await shot(page, '3-duree')
  await dialog.getByRole('spinbutton').press('Enter')
  await expect(dialog).toHaveCount(0)
  await expect(limit).toContainText('50 min')
  await expect(page.locator('.party-time').first()).toHaveText('encore 40 min')
  await page.waitForTimeout(100)
  await shot(page, '4-en-cours')
  for (const [name, width, height] of [['tablette', 1024, 768], ['telephone', 390, 844]] as const) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(100)
    expect(await page.evaluate('document.documentElement.scrollWidth - innerWidth')).toBeLessThanOrEqual(0)
    await shot(page, `5-${name}`)
  }
  await page.setViewportSize({ width: 1440, height: 900 })

  // Écran public par joueur : chacun voit aussi le temps qui reste.
  await page.getByRole('button', { name: 'Écran public' }).click()
  await page.getByRole('dialog').getByText('Par joueur').click()
  const [screen] = await Promise.all([page.waitForEvent('popup'), page.getByRole('dialog').getByRole('button', { name: 'Parties en cours' }).click()])
  await expect(screen.locator('.player-line').first().locator('.party-time')).toBeVisible()
  if (SHOTS) await screen.screenshot({ path: join(SHOTS, 'inscription-6-public.png') })
  await screen.close()

  // Retirée, la limite disparaît partout.
  await limit.click()
  await dialog.getByText('Sans limite').click()
  await dialog.getByRole('button', { name: 'Valider' }).click()
  await expect(limit).toContainText('–')
  await expect(page.locator('.party-time').first()).not.toContainText('encore')
})
