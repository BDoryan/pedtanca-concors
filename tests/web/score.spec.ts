import { expect, test } from '@playwright/test'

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
