import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

const SHOTS = process.env.PM_SCREENSHOTS
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `participants-${name}.png`) })
}

test.use({ viewport: { width: 1440, height: 900 } })

test('participants, écran public et impression : par équipe ou par joueur', async ({ page, context }) => {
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
  await page.getByLabel('Définir la quantité').fill('7')
  await page.getByRole('dialog').getByRole('button', { name: 'Continuer' }).click()
  const rows = page.locator('.team-row')
  await expect(rows).toHaveCount(7)

  // Avant le démarrage : on retire une équipe entière, jamais un seul de ses joueurs.
  const list = page.locator('.teams-panel')
  await expect(rows.first().locator('.delete')).toHaveCount(1)
  await list.getByRole('button', { name: 'Par joueur' }).click()
  await expect(rows).toHaveCount(14)
  await expect(rows.locator('.delete')).toHaveCount(0)
  await list.getByRole('button', { name: 'Par équipe' }).click()
  await page.getByRole('button', { name: 'Démarrer le concours' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Continuer' }).click()

  await page.getByRole('group', { name: 'Affichage' }).getByRole('button', { name: 'Participants', exact: true }).click()
  await expect(rows).toHaveCount(7)
  await list.getByRole('button', { name: 'Par joueur' }).click()
  await expect(rows).toHaveCount(14)
  const names = await rows.locator('.name').allTextContents()
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'fr')))
  await rows.nth(2).click()
  // Une seule ligne marquée, et la fiche de son équipe.
  await expect(page.locator('.team-row.selected')).toHaveCount(1)
  await expect(page.locator('.main-panel')).toContainText(names[2]!)
  await shot(page, '1-joueurs')

  const open = async (tool: string, group: string, content: string) => {
    await page.getByRole('button', { name: tool }).click()
    const dialog = page.getByRole('dialog')
    // Le choix de la liste est repris.
    await expect(dialog.getByRole('button', { name: 'Par joueur' })).toHaveAttribute('aria-pressed', 'true')
    await dialog.getByRole('button', { name: group }).click()
    await shot(page, `2-choix-${tool === 'Imprimer' ? 'impression' : 'ecran'}`)
    const [opened] = await Promise.all([context.waitForEvent('page'), dialog.getByRole('button', { name: content }).click()])
    await opened.setViewportSize({ width: 1440, height: 900 })
    return opened
  }
  const publicParties = await open('Écran public', 'Par joueur', 'Parties en cours')
  await expect(publicParties.locator('.player-line')).toHaveCount(12)
  await expect(publicParties.locator('.player-line').first()).toContainText(/Partie [1-3].*Équipe n°\d, avec .+contre Équipe n°\d : /s)
  await shot(publicParties, '3-ecran-parties')
  await publicParties.close()
  const publicRanking = await open('Écran public', 'Par joueur', 'Classement')
  await expect(publicRanking.locator('.ranking-table tbody tr')).toHaveCount(14)
  await shot(publicRanking, '4-ecran-classement')
  await publicRanking.close()
  const teamRanking = await open('Écran public', 'Par équipe', 'Classement')
  await expect(teamRanking.locator('.ranking-table tbody tr')).toHaveCount(7)
  await teamRanking.close()
  const sheet = await open('Imprimer', 'Par joueur', 'Parties en cours')
  await expect(sheet.locator('.sheet-players tbody tr')).toHaveCount(12)
  await expect(sheet.locator('.sheet-bye')).toContainText('exemptée ce tour-ci')
  await shot(sheet, '5-feuille-joueurs')
  await sheet.close()
})
