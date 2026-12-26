import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

const SHOTS = process.env.PM_SCREENSHOTS
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `poules-${name}.png`) })
}

test.use({ viewport: { width: 1440, height: 900 } })

/** Joue toutes les parties en cours : la première équipe gagne 13 à 7. */
async function playRound(page: Page) {
  const playable = page.locator('.board button.party-team')
  while ((await playable.count()) > 0) {
    const before = await playable.count()
    await playable.first().click()
    await page.getByRole('dialog').getByRole('button', { name: '7', exact: true }).click()
    await expect(playable).toHaveCount(before - 2)
  }
}

test('poules avec barrage, phase finale et concours B, jusqu’aux deux vainqueurs', async ({ page, context }) => {
  await page.addInitScript(() => localStorage.setItem('pedtanca:analytics', 'denied'))
  await page.goto('./app/')
  await page.getByRole('dialog', { name: 'Bienvenue !' }).getByRole('button', { name: 'Commencer' }).click()
  await page.locator('.sidebar').getByRole('button', { name: 'Créer un concours' }).click()
  await page.getByLabel('Nom du concours').fill('Challenge du club')
  const next = page.getByRole('button', { name: 'Suivant' })
  await next.click()
  const option = page.getByRole('switch', { name: /Ajouter un concours B/ })
  await expect(option).toHaveCount(0)
  await page.locator('.big-choice', { hasText: 'Poules, puis phase finale' }).click()
  await expect(option).not.toBeChecked()
  await option.check()
  await shot(page, '1-deroulement')
  await next.click()
  // Pas de mêlée tournante avec des poules : les équipes doivent durer.
  await page.locator('.big-choice', { hasText: 'Mêlée' }).click()
  await expect(page.getByRole('switch')).toHaveCount(0)
  await page.locator('.big-choice', { hasText: 'Équipes déjà formées' }).click()
  await next.click()
  await page.locator('.big-choice', { hasText: 'Doublette' }).click()
  await next.click()
  await next.click()
  await expect(page.locator('.wizard-summary')).toContainText('concours B pour les autres')
  await shot(page, '2-verification')
  await page.getByRole('button', { name: 'Créer le concours' }).click()

  await expect(page.locator('.main-panel .note')).toContainText('6')
  await page.getByRole('button', { name: "Effectuer une simulation d'équipe" }).click()
  await page.getByLabel('Définir la quantité').fill('11')
  await page.getByRole('dialog').getByRole('button', { name: 'Continuer' }).click()
  await page.getByRole('button', { name: 'Démarrer le concours' }).click()

  // 11 équipes : deux poules de 4 et une de 3.
  const rounds = page.locator('.board .round-row:not(.pools)')
  await expect(page.locator('.pool-card')).toHaveCount(3)
  await expect(page.locator('.pool-card li')).toHaveCount(11)
  await expect(rounds.first().locator('.round-title')).toHaveText('Poules, tour 1')
  await expect(rounds.first().locator('.party-card')).toHaveCount(5)
  await expect(page.getByRole('button', { name: 'Équipe en retard' })).toHaveCount(0)
  await shot(page, '3-poules')

  const [sheet] = await Promise.all([
    context.waitForEvent('page'),
    (async () => {
      await page.getByRole('button', { name: 'Imprimer' }).click()
      await page.getByRole('dialog').getByRole('button').filter({ hasText: 'Parties en cours' }).click()
    })()
  ])
  await expect(sheet.locator('.sheet-pools li')).toHaveCount(3)
  await expect(sheet.locator('.sheet-place').first()).toContainText('Poule ')
  await shot(sheet, '4-feuille')
  await sheet.close()

  await playRound(page)
  await page.getByRole('button', { name: 'Tirer la suite des poules' }).click()
  await expect(rounds.nth(1).locator('.round-section h3')).toHaveText(['Entre gagnants', 'Entre perdants'])
  // « Poule 2 » et la durée tiennent sur une seule ligne sous le titre, sur toutes les cartes.
  const heads = await rounds.first().locator('.party-meta').evaluateAll((all) => all.map((head) => head.getBoundingClientRect().height))
  expect(Math.max(...heads)).toBeLessThan(26)
  await shot(page, '5-tour2')

  // Le gagnant du premier tour ne change plus, seuls ses points se corrigent.
  await rounds.first().getByRole('button', { name: /Corriger/ }).first().click()
  await expect(page.getByRole('dialog')).toContainText('seuls les points peuvent changer')
  await expect(page.locator('.score-side').nth(1)).toBeDisabled()
  await shot(page, '6-correction')
  await page.getByRole('dialog').getByRole('button', { name: '3', exact: true }).click()
  await expect(rounds.first().locator('.party-card').first()).toContainText('3')

  await playRound(page)
  await page.getByRole('button', { name: 'Tirer les barrages' }).click()
  await expect(rounds.nth(2).locator('.round-title')).toHaveText('Barrages')
  await playRound(page)
  await expect(page.locator('.pool-card .qualified')).toHaveCount(6)
  await page.getByRole('button', { name: 'Tirer la phase finale' }).click()
  await expect(rounds.nth(3).locator('.round-section h3')).toHaveText(['Concours A · Cadrage', 'Concours B · Cadrage'])
  await shot(page, '7-cadrage')

  for (let guard = 0; guard < 6; guard++) {
    await playRound(page)
    const draw = page.getByRole('button', { name: 'Tirer le tour suivant' })
    if ((await draw.count()) === 0) break
    const drawn = await rounds.count()
    await draw.click()
    await expect(rounds).toHaveCount(drawn + 1)
  }
  const end = page.locator('.next-round')
  await expect(end).toContainText(/Équipe n°\d+ gagne le concours A ! Équipe n°\d+ gagne le concours B !/)
  await expect(end.getByRole('button')).toHaveCount(1)
  await end.scrollIntoViewIfNeeded()
  await shot(page, '8-finales')

  // Fiche d'une équipe : sa poule, et les étapes par leur nom.
  await page.getByRole('group', { name: 'Affichage' }).getByRole('button', { name: 'Participants', exact: true }).click()
  await page.locator('.team-row').first().click()
  await expect(page.locator('.team-sheet')).toContainText(/Poule [1-3]/)
  // Dans une poule de 3, l'équipe qui attend ne joue qu'à partir du tour 2.
  await expect(page.locator('.result-row').last()).toContainText(/Poules, tour [12]/)
  // « Concours A · Demi-finales » ne passe pas sous le score.
  const overlaps = await page.locator('.result-row').evaluateAll((rows) =>
    rows.filter((row) => {
      const round = row.querySelector('.result-round')!
      return round.getBoundingClientRect().left + round.scrollWidth > row.querySelector('.result-score')!.getBoundingClientRect().left
    }).length
  )
  expect(overlaps).toBe(0)
  await shot(page, '9-fiche')
  await page.getByRole('group', { name: 'Affichage' }).getByRole('button', { name: 'Tableau', exact: true }).click()

  const champion = (await end.innerText()).match(/(Équipe n°\d+) gagne le concours A/)![1]!
  await end.getByRole('button', { name: 'Terminer le concours' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Oui' }).click()
  await expect(page.locator('.final-ranking tbody tr')).toHaveCount(11)
  await expect(page.locator('.final-ranking tbody tr').first()).toContainText(champion)
  await page.locator('.final-ranking').scrollIntoViewIfNeeded()
  await shot(page, '10-classement')
})
