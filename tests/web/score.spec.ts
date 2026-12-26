import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

const SHOTS = process.env.PM_SCREENSHOTS
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `score-${name}.png`) })
}

test.use({ viewport: { width: 1440, height: 900 } })

test('changer d’équipe gagnante dans la fenêtre de score enregistre bien l’équipe choisie', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('pedtanca:analytics', 'denied'))
  await page.goto('./app/')
  await page.getByRole('dialog', { name: 'Bienvenue !' }).getByRole('button', { name: 'Commencer' }).click()
  await page.locator('.sidebar').getByRole('button', { name: 'Créer un concours' }).click()
  await page.getByLabel('Nom du concours').fill('Concours du club')
  const next = page.getByRole('button', { name: 'Suivant' })
  await next.click()
  await next.click()
  await next.click()
  await page.locator('.big-choice', { hasText: 'Doublette' }).click()
  await next.click()
  await next.click()
  await page.getByRole('button', { name: 'Créer le concours' }).click()
  await page.getByRole('button', { name: "Effectuer une simulation d'équipe" }).click()
  await page.getByLabel('Définir la quantité').fill('4')
  await page.getByRole('dialog').getByRole('button', { name: 'Continuer' }).click()
  await page.getByRole('button', { name: 'Démarrer le concours' }).click()

  const teams = page.locator('.party-card').first().locator('.party-team')
  await expect(teams).toHaveCount(2)
  const other = (await teams.nth(1).locator('.party-team-name').textContent()) ?? ''
  // Clic sur la première équipe, puis changement d'avis dans la fenêtre.
  await teams.first().click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('.score-side').nth(1).click()
  await expect(dialog.locator('.score-side.winner .score-side-name')).toHaveText(other)
  await dialog.getByRole('button', { name: '7', exact: true }).click()

  await expect(teams.nth(1)).toHaveClass(/winner/)
  await expect(teams.nth(1).locator('.party-points')).toContainText('13')
  await expect(teams.first()).toHaveClass(/loser/)
  await expect(teams.first().locator('.party-points')).toContainText('7')
})

test('parties en 11 points avec une durée limite', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-26T14:00:00') })
  await page.addInitScript(() => localStorage.setItem('pedtanca:analytics', 'denied'))
  await page.goto('./app/')
  await page.getByRole('dialog', { name: 'Bienvenue !' }).getByRole('button', { name: 'Commencer' }).click()
  await page.locator('.sidebar').getByRole('button', { name: 'Créer un concours' }).click()
  await page.getByLabel('Nom du concours').fill('Concours du soir')
  const next = page.getByRole('button', { name: 'Suivant' })
  await next.click()
  await next.click()
  await next.click()
  await page.locator('.big-choice', { hasText: 'Doublette' }).click()
  await next.click()
  // L'étape « Parties » : l'habitude est choisie d'avance.
  await expect(page.getByRole('heading', { name: 'Comment se jouent les parties ?' })).toBeVisible()
  await expect(page.getByRole('radio', { name: '13 points' })).toBeChecked()
  await expect(page.getByRole('radio', { name: 'Sans limite' })).toBeChecked()
  await next.click()
  const summary = page.locator('.wizard-summary')
  await expect(summary).toContainText('En 13 points, sans limite de temps')
  await summary.getByRole('button', { name: 'Modifier' }).last().click()
  // Sur mesure : une valeur impossible bloque la suite.
  const points = page.getByRole('group', { name: 'Score à atteindre' })
  const minutes = page.getByRole('group', { name: 'Durée limite' })
  await points.getByText('Autre').click()
  await points.getByRole('spinbutton').fill('40')
  await expect(next).toBeDisabled()
  await points.getByRole('spinbutton').fill('15')
  await minutes.getByText('Autre').click()
  await expect(minutes.getByRole('spinbutton')).toHaveValue('60')
  await minutes.getByRole('spinbutton').fill('')
  await expect(next).toBeDisabled()
  await minutes.getByRole('spinbutton').fill('100')
  await shot(page, '1-reglages')
  await next.click()
  await expect(summary).toContainText('En 15 points, 1 h 40 au plus')
  // La valeur sur mesure est retrouvée en revenant, puis remplacée par des choix courants.
  await summary.getByRole('button', { name: 'Modifier' }).last().click()
  await expect(minutes.getByRole('spinbutton')).toHaveValue('100')
  await points.getByText('11 points').click()
  await minutes.getByText('45 min').click()
  await expect(page.getByRole('spinbutton')).toHaveCount(0)
  await next.click()
  await expect(summary).toContainText('En 11 points, 45 min au plus')
  await shot(page, '2-verification')
  await page.getByRole('button', { name: 'Créer le concours' }).click()
  await page.getByRole('button', { name: "Effectuer une simulation d'équipe" }).click()
  await page.getByLabel('Définir la quantité').fill('5')
  await page.getByRole('dialog').getByRole('button', { name: 'Continuer' }).click()
  await page.getByRole('button', { name: 'Démarrer le concours' }).click()
  await expect(page.getByRole('dialog')).toContainText('11 à 5')
  await page.getByRole('dialog').getByRole('button', { name: 'Continuer' }).click()

  await expect(page.locator('.bye-result')).toHaveText('Gagne 11 à 5')
  const card = page.locator('.party-card').first()
  await expect(card.locator('.party-time')).toHaveText('encore 45 min')
  await page.clock.runFor('20:00')
  await expect(card.locator('.party-time')).toHaveText('encore 25 min')
  await page.clock.runFor('26:00')
  await expect(card.locator('.party-time')).toHaveText('Temps écoulé')
  await shot(page, '3-temps-ecoule')

  // Le temps a arrêté la partie à 8 contre 6.
  await card.locator('.party-team').first().click()
  const dialog = page.getByRole('dialog', { name: 'Résultat de la partie' })
  const [winner, loser] = [dialog.locator('.score-grid').first(), dialog.locator('.score-grid').last()]
  await expect(winner.getByRole('button', { name: '11', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(loser.getByRole('button')).toHaveCount(11)
  // Les boutons des deux équipes ont exactement la même taille.
  const sizes = await dialog.locator('.score-button').evaluateAll((buttons) =>
    buttons.map((button) => {
      const { width, height } = button.getBoundingClientRect()
      return `${Math.round(width)} × ${Math.round(height)}`
    })
  )
  expect(new Set(sizes).size).toBe(1)
  await winner.getByRole('button', { name: '8', exact: true }).click()
  await expect(loser.getByRole('button', { name: '8', exact: true })).toBeDisabled()
  await shot(page, '4-saisie')
  await loser.getByRole('button', { name: '6', exact: true }).click()
  await expect(card.locator('.party-points')).toHaveText(['8 points', '6 points'])
})
