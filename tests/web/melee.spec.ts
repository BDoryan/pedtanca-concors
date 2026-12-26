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
  await next.click()
  await page.locator('.big-choice', { hasText: 'Mêlée' }).click()
  await shot(page, '1-assistant')
  await next.click()
  // Pas de mêlée en tête-à-tête.
  await expect(page.locator('.big-choice')).toHaveCount(2)
  await page.locator('.big-choice', { hasText: 'Doublette' }).click()
  await next.click()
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
    page.getByRole('dialog').getByRole('button', { name: 'Parties en cours' }).click()
  ])
  await expect(sheet.locator('.sheet-lookup li')).toHaveCount(11)
  await expect(sheet.locator('.sheet-lookup li').filter({ hasText: 'Alice Martin' })).toHaveText(/^Alice Martin → Équipe n°[1-4], partie [12]$/i)
  await shot(sheet, '4-feuille')
  await sheet.close()

  // Annuler le démarrage rend la liste des joueurs ; les équipes ne sont pas encore tirées.
  await page.getByRole('button', { name: 'Annuler la dernière action' }).click()
  await expect(page.locator('.team-row')).toHaveCount(11)
  await page.getByRole('button', { name: 'Par équipe' }).click()
  await expect(page.locator('.team-list')).toContainText('Les équipes seront tirées au sort au démarrage.')
})

test('mêlée tournante : option de la mêlée, nouvelles équipes à chaque tour, classement par joueur', async ({ page, context }) => {
  await page.addInitScript(() => localStorage.setItem('pedtanca:analytics', 'denied'))
  await page.goto('./app/')
  await page.getByRole('dialog', { name: 'Bienvenue !' }).getByRole('button', { name: 'Commencer' }).click()
  await page.locator('.sidebar').getByRole('button', { name: 'Créer un concours' }).click()
  await page.getByLabel('Nom du concours').fill('Mêlée tournante')
  const next = page.getByRole('button', { name: 'Suivant' })
  await next.click()
  await next.click()
  // L'option n'apparaît qu'une fois la mêlée choisie.
  const option = page.getByRole('switch', { name: /Changer les équipes à chaque tour/ })
  await expect(page.locator('.big-choice')).toHaveCount(2)
  await expect(option).toHaveCount(0)
  await page.locator('.big-choice', { hasText: 'Mêlée' }).click()
  await expect(option).not.toBeChecked()
  await option.check()
  await expect(page.locator('.wizard-option')).toContainText('Mêlée tournante : nouveaux partenaires')
  await page.waitForTimeout(250)
  await shot(page, '5-option')
  await next.click()
  await page.locator('.big-choice', { hasText: 'Doublette' }).click()
  await next.click()
  await next.click()
  await expect(page.locator('.wizard-summary')).toContainText('Mêlée tournante en doublette')
  await page.getByRole('button', { name: 'Créer le concours' }).click()

  await page.getByLabel('Nom du joueur').fill('Alice Martin')
  await page.getByLabel('Nom du joueur').press('Enter')
  await expect(page.locator('.register-done')).toContainText('Alice Martin')
  await page.getByRole('button', { name: 'Inscrire des joueurs fictifs' }).click()
  await page.getByLabel('Définir la quantité').fill('7')
  await page.getByRole('dialog').getByRole('button', { name: 'Continuer' }).click()
  await page.getByRole('button', { name: 'Démarrer le concours' }).click()

  const rounds = page.locator('.board .round-row')
  const play = async (round: number) => {
    for (const index of [0, 1]) {
      await rounds.nth(round - 1).locator('.party-card').nth(index).locator('button.party-team').first().click()
      await page.getByRole('dialog').getByRole('button', { name: '7', exact: true }).click()
    }
  }
  const names = async (round: number) =>
    (await rounds.nth(round - 1).locator('.party-team-players').allInnerTexts()).map((team) => team.split(', ').sort().join('/'))
  await expect(rounds.first().locator('.party-card')).toHaveCount(2)
  await play(1)
  await expect(page.locator('.next-round')).toContainText('de nouvelles équipes')
  await page.getByRole('button', { name: 'Tirer le tour n°2' }).click()
  await expect(rounds).toHaveCount(2)
  // Numéros repris à 1 à chaque tour, et aucune équipe du tour 1 conservée.
  expect((await rounds.nth(1).locator('.party-team-name').allInnerTexts()).sort()).toEqual(['Équipe n°1', 'Équipe n°2', 'Équipe n°3', 'Équipe n°4'])
  const before = await names(1)
  expect((await names(2)).filter((team) => before.includes(team))).toEqual([])
  await shot(page, '6-tournante-tableau')

  // Vue « Participants », par joueur : la fiche d'un joueur dit avec qui et contre qui il a joué.
  await page.getByRole('group', { name: 'Affichage' }).getByRole('button', { name: 'Participants', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Par joueur' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Par équipe' }).click()
  await expect(page.locator('.team-row')).toHaveCount(4)
  // Une équipe du tour s'ouvre aussi : sa partie et ses joueurs, puis la fiche d'un joueur.
  await page.locator('.team-list .team-row').filter({ hasText: 'Alice Martin' }).click()
  await expect(page.locator('.team-list .team-row.selected')).toContainText('Alice Martin')
  const teamSheet = page.locator('.main-panel')
  await expect(teamSheet.getByRole('heading', { level: 2 })).toHaveText(/^Équipe n°[1-4]$/)
  await expect(teamSheet.locator('.party-row')).toHaveCount(1)
  await expect(teamSheet.locator('.team-players-list .team-row')).toHaveCount(2)
  await shot(page, '6b-tournante-equipe')
  await teamSheet.locator('.team-players-list .team-row').filter({ hasText: 'Alice Martin' }).click()
  await expect(page.getByRole('region', { name: 'Alice Martin' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Par joueur' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.team-list .team-row.selected')).toContainText('Alice Martin')
  await page.locator('.team-list .team-row.selected').click()
  await expect(page.locator('.team-row')).toHaveCount(8)
  await expect(page.locator('.contest-pane .meta')).toHaveText('8 joueurs')
  await page.locator('.team-row').filter({ hasText: 'Alice Martin' }).click()
  const sheet = page.getByRole('region', { name: 'Alice Martin' })
  await expect(sheet).toContainText(/Équipe n°[1-4], avec /)
  await expect(page.locator('.result-row')).toHaveCount(1)
  await expect(page.locator('.result-row .result-partners')).toContainText('avec ')
  await shot(page, '7-tournante-fiche')

  await page.getByRole('button', { name: 'Joueur en retard' }).click()
  await page.getByRole('dialog').getByLabel('Nom du joueur').fill('Zoé Retard')
  await page.getByRole('dialog').getByRole('button', { name: 'Inscrire ce joueur' }).click()
  await expect(page.getByRole('dialog')).toContainText('Zoé Retard jouera au prochain tirage.')
  await page.getByRole('dialog').getByRole('button', { name: "D'accord" }).click()
  await expect(page.locator('.team-row')).toHaveCount(9)

  await page.getByRole('button', { name: 'Abandon du joueur' }).click()
  await expect(page.getByRole('dialog', { name: 'Alice Martin abandonne ?' })).toContainText('continue pour ses partenaires')
  await page.getByRole('dialog').getByRole('button', { name: 'Oui' }).click()
  await expect(page.locator('.team-row.withdrawn')).toContainText('Alice Martin')

  // Impression : par joueur ou par équipe, comme pour les autres concours.
  const printRanking = async (group: string, rows: number) => {
    await page.getByRole('button', { name: 'Imprimer' }).click()
    await page.getByRole('dialog').getByRole('button', { name: group }).click()
    const [ranking] = await Promise.all([
      context.waitForEvent('page'),
      page.getByRole('dialog').getByRole('button', { name: 'Classement' }).click()
    ])
    await expect(ranking.locator('.sheet-ranking tbody tr')).toHaveCount(rows)
    await ranking.close()
  }
  await printRanking('Par joueur', 9)
  await printRanking('Par équipe', 4)
  await page.getByRole('group', { name: 'Affichage' }).getByRole('button', { name: 'Tableau', exact: true }).click()
  await play(2)
  await page.getByRole('button', { name: 'Terminer le concours' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Oui' }).click()
  await expect(page.locator('.final-ranking tbody tr')).toHaveCount(9)
  await expect(page.locator('.final-ranking')).not.toContainText('Équipe n°')
  await shot(page, '8-tournante-fin')
})
