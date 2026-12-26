import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

const SHOTS = process.env.PM_SCREENSHOTS
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `melee-${name}.png`) })
}

test.use({ viewport: { width: 1440, height: 900 } })

test('mêlée : inscriptions une par une, tirage des équipes au démarrage, feuille par joueur', async ({ page, context }) => {
  await page.addInitScript(() => localStorage.setItem('pedtanca:analytics', 'denied'))
  await page.goto('./app/')
  await page.getByRole('dialog', { name: 'Bienvenue !' }).getByRole('button', { name: 'Commencer' }).click()
  await page.locator('.sidebar').getByRole('button', { name: 'Créer un concours' }).click()
  await page.getByLabel('Nom du concours').fill('Mêlée du vendredi')
  const next = page.getByRole('button', { name: 'Suivant' })
  await next.click()
  await page.locator('.big-choice', { hasText: 'Mêlée' }).click()
  await shot(page, '1-assistant')
  await next.click()
  // Pas de mêlée en tête-à-tête.
  await expect(page.locator('.big-choice')).toHaveCount(2)
  await page.locator('.big-choice', { hasText: 'Doublette' }).click()
  await next.click()
  await expect(page.locator('.wizard-summary')).toContainText('Mêlée en doublette · 2 joueurs · Pétanque')
  await page.getByRole('button', { name: 'Créer le concours' }).click()

  // Un seul champ, et pas de fenêtre à fermer après chaque joueur.
  const name = page.getByLabel('Nom du joueur')
  for (const player of ['Alice Martin', 'Bruno Petit']) {
    await name.fill(player)
    await name.press('Enter')
    await expect(page.locator('.register-done')).toContainText(player)
    await expect(name).toHaveValue('')
    await expect(name).toBeFocused()
  }
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.team-row')).toHaveCount(2)
  await expect(page.locator('.note')).toContainText('Encore 6 joueur(s)')
  await expect(page.locator('.contest-pane .meta')).toHaveText('2 joueurs')
  await name.fill('alice martin')
  await name.press('Enter')
  await expect(page.getByRole('dialog')).toContainText('alice martin est déjà inscrit(e)')
  await page.getByRole('dialog').getByRole('button', { name: "D'accord" }).click()

  await page.getByRole('button', { name: 'Inscrire des joueurs fictifs' }).click()
  await page.getByLabel('Définir la quantité').fill('9')
  await page.getByRole('dialog').getByRole('button', { name: 'Continuer' }).click()
  await expect(page.locator('.stat').filter({ hasText: 'Joueurs' }).locator('.stat-value')).toHaveText('11')
  await expect(page.locator('.note')).toContainText('1 doublette et 3 triplettes')
  await shot(page, '2-inscriptions')

  // 11 joueurs : quatre équipes, deux parties, personne d'exempté.
  await page.getByRole('button', { name: 'Démarrer le concours' }).click()
  await expect(page.locator('.board .party-card')).toHaveCount(2)
  await expect(page.locator('.board .bye-card')).toHaveCount(0)
  await expect(page.locator('.board')).toContainText('Alice Martin')
  await expect(page.locator('.contest-pane .meta')).toHaveText('4 équipes')
  await shot(page, '3-tableau')

  // Feuille des rencontres : chaque joueur y trouve son équipe.
  await page.getByRole('button', { name: 'Imprimer' }).click()
  const [sheet] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('dialog').getByRole('button', { name: 'Rencontres' }).click()
  ])
  await expect(sheet.locator('.sheet-lookup li')).toHaveCount(11)
  await expect(sheet.locator('.sheet-lookup li').filter({ hasText: 'Alice Martin' })).toHaveText(/^Alice Martin → Équipe n°[1-4], partie [12]$/i)
  await shot(sheet, '4-feuille')
  await sheet.close()

  // Annuler le démarrage rend la liste des joueurs.
  await page.getByRole('button', { name: 'Annuler la dernière action' }).click()
  await expect(page.locator('.team-row')).toHaveCount(11)
})
