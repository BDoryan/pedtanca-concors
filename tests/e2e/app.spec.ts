import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { checkAnalytics } from '../analytics'
import { FakeCloudApi } from '../cloud-api'

const SHOTS = process.env.PM_SCREENSHOTS
const HEADLESS = process.env.PM_HEADED ? [] : ['--ozone-platform=headless']

async function launch(userData: string, env: Record<string, string> = {}): Promise<{ app: ElectronApplication; page: Page }> {
  const app = await electron.launch({
    args: [...HEADLESS, join(import.meta.dirname, '../../out/main/index.js')],
    env: { ...process.env, PM_USER_DATA: userData, ...env }
  })
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await fitWindows(app)
  return { app, page }
}

/**
 * Sans affichage, l'écran virtuel fait 1×1 pixel et les fenêtres agrandies prennent cette taille :
 * on attend qu'elles soient visibles, puis on leur donne une taille d'écran ordinaire.
 */
async function fitWindows(app: ElectronApplication): Promise<void> {
  await expect
    .poll(() =>
      app.evaluate(({ BrowserWindow }) => {
        let pending = 0
        for (const window of BrowserWindow.getAllWindows()) {
          if (!window.isVisible()) {
            pending++
            continue
          }
          const { width, height } = window.getBounds()
          if (width < 1000 || height < 700) {
            window.unmaximize()
            window.setBounds({ x: 0, y: 0, width: 1440, height: 900 })
          }
        }
        return pending
      })
    )
    .toBe(0)
}

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) })
}

async function okay(page: Page): Promise<void> {
  await page.getByRole('dialog').getByRole('button', { name: "D'accord" }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

test('PostHog respecte le consentement sur ordinateur', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'pm-analytics-'))
  try {
    const { app, page } = await launch(userData)
    try {
      // L'adresse réelle de la page contient le dossier de l'application : elle ne doit jamais être envoyée.
      await checkAnalytics(page, 'desktop', ['file:', join(import.meta.dirname, '../../out')])
    } finally {
      await app.close()
    }
  } finally {
    rmSync(userData, { recursive: true, force: true })
  }
})

test('parcours complet : création, inscriptions, tours, annuler, écrans publics, impression, fin', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'pm-e2e-'))
  try {
    let { app, page } = await launch(userData)

    // Accueil : le partage des statistiques se règle depuis les paramètres.
    // Première ouverture : présentation du projet, puis « Commencer ».
    const firstRun = page.getByRole('dialog', { name: 'Bienvenue !' })
    await expect(firstRun).toBeVisible()
    for (const point of ['Un projet étudiant', 'Entièrement gratuit', 'Libre et open source', 'Vos données restent chez vous']) {
      await expect(firstRun).toContainText(point)
    }
    await expect(firstRun.getByRole('button', { name: 'Commencer' })).toBeFocused()
    await expect(firstRun.getByRole('button', { name: 'Se connecter' })).toBeVisible()
    await shot(page, '00a-premiere-ouverture')
    await firstRun.getByRole('button', { name: 'Commencer' }).click()
    await expect(page.getByRole('heading', { name: 'Bonjour !' })).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /import|export|crédit|journal/i })).toHaveCount(0)
    await expect(page.getByRole('checkbox', { name: 'Partager des statistiques anonymes' })).toHaveCount(0)
    await expect(page.locator('.how-steps li')).toHaveCount(3)

    // Mise à jour automatique : désactivée hors application installée, seule la version s'affiche.
    const updatePanel = page.getByRole('region', { name: 'Mise à jour de Concors' })
    await expect(updatePanel.locator('.app-version')).toHaveText(/^Version \d+\.\d+\.\d+$/)
    // Un menu qui respire : un seul bouton plein, le reste en lignes simples.
    await expect(page.locator('.sidebar .btn')).toHaveText(['Créer un concours'])
    const suiteLink = updatePanel.getByRole('link', { name: 'Propulsé par PedTanca' })
    await expect(suiteLink.getByRole('img', { name: 'PedTanca' })).toBeVisible()
    await expect(updatePanel.getByText('Créé par')).toHaveCount(0)
    await expect(updatePanel.getByRole('button')).toHaveCount(0)
    // « Un problème ? Une idée ? » ouvre le formulaire du dépôt (le navigateur est remplacé ici).
    await app.evaluate(({ shell }) => {
      ;(globalThis as { openedUrls?: string[] }).openedUrls = []
      shell.openExternal = async (url: string) => {
        ;(globalThis as { openedUrls?: string[] }).openedUrls?.push(url)
      }
    })
    await page.locator('.sidebar').getByRole('button', { name: 'Un problème ? Une idée ?' }).click()
    const openedUrls = () => app.evaluate(() => (globalThis as { openedUrls?: string[] }).openedUrls ?? [])
    await expect.poll(openedUrls).toHaveLength(1)
    const report = new URL((await openedUrls())[0] ?? '')
    expect(report.origin + report.pathname).toBe('https://www.pedtanca.fr/signaler/')
    expect(report.searchParams.get('version')).toMatch(/^\d+\.\d+\.\d+$/)
    expect(report.searchParams.get('appareil')).toMatch(/^Ordinateur (Windows|Mac|Linux), application, écran \d+ × \d+$/)
    expect(report.searchParams.has('concours')).toBe(false)
    // Pied : suite PedTanca. Paramètres : version, mises à jour et dépôt GitHub.
    await suiteLink.click()
    await page.getByRole('button', { name: 'Paramètres' }).click()
    const about = page.getByRole('region', { name: 'À propos de Concors' })
    await about.getByRole('button', { name: 'Voir le projet sur GitHub' }).click()
    await expect.poll(openedUrls).toEqual([
      report.toString(),
      'https://www.pedtanca.fr/',
      'https://github.com/BDoryan/pedtanca-concors'
    ])
    // États envoyés comme le ferait le module de mise à jour.
    const sendUpdate = (status: object) =>
      app.evaluate(({ BrowserWindow }, payload) => {
        for (const window of BrowserWindow.getAllWindows()) window.webContents.send('update:changed', payload)
      }, status)
    await sendUpdate({ state: 'downloading', version: '9.9.9', percent: 42, current: '2.0.1' })
    await expect(updatePanel.getByRole('status')).toContainText('Mise à jour 9.9.9')
    await expect(updatePanel.getByRole('status')).toContainText('Téléchargement… 42 %')
    await expect(about.getByRole('button', { name: 'Vérifier les mises à jour' })).toHaveCount(0)
    await sendUpdate({ state: 'ready', version: '9.9.9', current: '2.0.1' })
    await expect(updatePanel.getByRole('status')).toContainText('Version 9.9.9 prête')
    await expect(updatePanel.getByRole('button', { name: 'Redémarrer maintenant' })).toBeVisible()
    await shot(page, '00-mise-a-jour-prete')
    await sendUpdate({ state: 'up-to-date', current: '2.0.1' })
    await expect(updatePanel.getByRole('status')).toHaveCount(0)
    await expect(about.getByRole('status')).toHaveText('Concors est à jour.')
    await expect(about.getByRole('button', { name: 'Vérifier les mises à jour' })).toBeEnabled()
    await sendUpdate({ state: 'disabled', current: '2.0.0' })
    await expect(about.getByRole('button', { name: 'Vérifier les mises à jour' })).toHaveCount(0)
    await page.locator('.sidebar').getByRole('button', { name: 'Tableau de bord' }).click()
    await shot(page, '01-accueil')

    // Barre latérale : réduite à ses icônes, elle laisse la place au contenu et garde ses boutons.
    const sidebar = page.locator('.sidebar')
    const brand = sidebar.getByRole('button', { name: 'Concors — Logiciel de concours de pétanque' })
    const wordmark = brand.locator('.sidebar-wordmark')
    const tagline = brand.locator('.sidebar-tagline')
    const mark = brand.locator('.sidebar-mark')
    const contentLeft = async () => (await page.locator('.dashboard-content').boundingBox())!.x
    expect(await contentLeft()).toBe(300)
    await expect(wordmark).toBeVisible()
    await expect(mark).toBeVisible()
    await expect(tagline).toHaveCSS('white-space', 'nowrap')
    const markBounds = (await mark.boundingBox())!
    const taglineBounds = (await tagline.boundingBox())!
    expect((await wordmark.boundingBox())!.y).toBeCloseTo(markBounds.y)
    expect(taglineBounds.y + taglineBounds.height).toBeCloseTo(markBounds.y + markBounds.height)
    expect((await brand.boundingBox())!.width).toBeLessThanOrEqual(240)
    // La languette est au milieu du bord du menu, ouvert ou fermé.
    const toggleMiddle = async (name: string) => {
      const box = (await sidebar.getByRole('button', { name }).boundingBox())!
      return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) }
    }
    const height = (await page.locator('.dashboard').boundingBox())!.height
    expect(await toggleMiddle('Fermer le menu')).toEqual({ x: 300, y: Math.round(height / 2) })
    await sidebar.getByRole('button', { name: 'Fermer le menu' }).click()
    await expect.poll(contentLeft).toBe(76)
    await expect(mark).toBeVisible()
    await expect(wordmark).toBeHidden()
    await expect(sidebar.getByRole('button', { name: 'Tableau de bord' })).toBeVisible()
    await expect(updatePanel).toBeHidden()
    expect(await toggleMiddle('Ouvrir le menu')).toEqual({ x: 76, y: Math.round(height / 2) })
    await shot(page, '01b-menu-ferme')
    // Le choix est retenu à la prochaine ouverture.
    await page.reload()
    await expect.poll(contentLeft).toBe(76)
    await expect(mark).toBeVisible()
    await brand.click()
    await expect(page.getByRole('heading', { name: 'Bonjour !' })).toBeVisible()
    await sidebar.getByRole('button', { name: 'Ouvrir le menu' }).click()
    await expect.poll(contentLeft).toBe(300)
    await expect(wordmark).toBeVisible()
    await expect(updatePanel).toBeVisible()

    // Assistant : une question par écran.
    await page.locator('.sidebar').getByRole('button', { name: 'Créer un concours' }).click()
    await expect(page.getByRole('heading', { name: 'Comment s’appelle votre concours ?' })).toBeVisible()
    await expect(page.locator('.stepper li')).toHaveText(['1Nom', '2Déroulement', '3Inscription', '4Équipes', '5Parties', '6Vérification'])
    const next = page.getByRole('button', { name: 'Suivant' })
    await expect(next).toBeDisabled()
    await page.getByLabel('Nom du concours').fill('Concours du dimanche')
    await shot(page, '02-assistant-etape1')
    await next.click()
    // Nombre de parties au choix : le déroulement habituel, choisi d'avance.
    await expect(page.getByRole('heading', { name: 'Comment se déroule le concours ?' })).toBeVisible()
    await expect(page.getByRole('radio', { name: /Nombre de parties au choix/ })).toBeChecked()
    await shot(page, '02b-assistant-deroulement')
    await next.click()
    // Équipes déjà formées : le cas courant, choisi d'avance.
    await expect(page.getByRole('heading', { name: 'Comment sont formées les équipes ?' })).toBeVisible()
    await expect(page.getByRole('radio', { name: /Équipes déjà formées/ })).toBeChecked()
    await next.click()
    await expect(page.getByRole('heading', { name: 'Combien de joueurs par équipe ?' })).toBeVisible()
    // Aucune formation n'est choisie d'avance : c'est le seul vrai choix à faire.
    await expect(next).toBeDisabled()
    await page.locator('.big-choice', { hasText: 'Doublette' }).click()
    await shot(page, '03-assistant-etape2')
    await next.click()
    await expect(page.getByRole('heading', { name: 'Comment se jouent les parties ?' })).toBeVisible()
    await next.click()
    const summary = page.locator('.wizard-summary')
    await expect(summary).toContainText('Concours du dimanche')
    await expect(summary).toContainText('Doublette · 2 joueurs · Pétanque')
    await shot(page, '03b-assistant-verification')
    // « Modifier » ramène à l'étape concernée, sans rien perdre.
    await summary.getByRole('button', { name: 'Modifier' }).first().click()
    await expect(page.getByLabel('Nom du concours')).toHaveValue('Concours du dimanche')
    await next.click()
    await next.click()
    await next.click()
    await next.click()
    await next.click()
    await page.getByRole('button', { name: 'Créer le concours' }).click()

    // Gestion des équipes.
    await expect(page.getByRole('heading', { name: 'CONCOURS DU DIMANCHE' })).toBeVisible()
    await expect(page.getByLabel('Joueur n°3')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Démarrer le concours' })).toBeDisabled()
    await page.getByLabel('Joueur n°1').fill('Alice Martin')
    await page.getByLabel('Joueur n°2').fill('Bruno Petit')
    await page.getByLabel('Joueur n°2').press('Enter')
    await expect(page.getByRole('dialog')).toContainText("le numéro de l'équipe est 1")
    await okay(page)

    // Joueur déjà inscrit : refusé.
    await page.getByLabel('Joueur n°1').fill('alice martin')
    await page.getByRole('button', { name: 'Ajouter cette équipe' }).click()
    await expect(page.getByRole('dialog')).toContainText('alice martin')
    await okay(page)
    await page.getByLabel('Joueur n°1').fill('')

    // Simulation de 4 équipes : 5 équipes, nombre impair.
    await page.getByRole('button', { name: "Effectuer une simulation d'équipe" }).click()
    await page.getByLabel('Définir la quantité').fill('4')
    await page.getByRole('dialog').getByRole('button', { name: 'Continuer' }).click()
    await expect(page.locator('.stat').filter({ hasText: 'Équipes' }).locator('.stat-value')).toHaveText('5')
    await expect(page.locator('.stat').filter({ hasText: 'Joueurs' }).locator('.stat-value')).toHaveText('10')
    await shot(page, '04-equipes')

    // Terrains : 12 terrains, chaque partie en reçoit un au tirage.
    await page.getByRole('button', { name: /^Terrains/ }).click()
    await page.getByRole('dialog').getByLabel('Nombre de terrains').fill('12')
    await page.getByRole('dialog').getByRole('button', { name: 'Valider' }).click()
    await expect(page.getByRole('button', { name: /^Terrains/ }).locator('strong')).toHaveText('12')

    // Démarrage avec un nombre impair : avertissement puis tableau.
    await page.getByRole('button', { name: 'Démarrer le concours' }).click()
    await expect(page.getByRole('dialog')).toContainText("nombre d'équipes pair")
    await page.getByRole('dialog').getByRole('button', { name: 'Continuer' }).click()
    const board = page.locator('.board')
    await expect(board.locator('.round-row')).toHaveCount(1)
    await expect(board.locator('.party-card')).toHaveCount(2)
    await expect(board.locator('.bye-card')).toHaveCount(1)
    // Joueurs affichés par défaut ; l'interrupteur et le zoom sont dans la barre du bas du tableau, plus en haut.
    await expect(board.getByRole('switch', { name: 'Afficher les joueurs' })).toBeChecked()
    await expect(board.locator('.party-team-players').first()).toBeVisible()
    await expect(page.locator('.navbar').getByRole('switch')).toHaveCount(0)
    await expect(page.locator('.navbar .zoom-group')).toHaveCount(0)
    await expect(board.locator('.board-toolbar .zoom-label')).toHaveText('100%')
    await expect(board.locator('.board-toolbar')).toContainText("Cliquez sur l'équipe gagnante")
    await expect(board.locator('.party-card')).not.toContainText(["Cliquez sur l'équipe gagnante"])
    // Les deux barres tiennent sur une seule ligne.
    expect(await page.locator('.navbar').evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
    expect((await board.locator('.board-toolbar').boundingBox())!.height).toBeLessThan(70)
    // Le titre du tour est un en-tête placé au-dessus de ses parties.
    const header = (await board.locator('.round-header').first().boundingBox())!
    const firstCard = (await board.locator('.party-card').first().boundingBox())!
    expect(header.y + header.height).toBeLessThanOrEqual(firstCard.y)
    // En-tête d'une partie : terrain et durée sous le titre, sur une ligne, sans se chevaucher.
    const head = board.locator('.party-card').first().locator('.party-head')
    await expect(head.locator('.terrain-badge')).toHaveText('Terrain 1')
    // La durée seule : « En cours » est réservé aux lecteurs d'écran.
    await expect(head.locator('.party-time')).toHaveText("moins d'1 min")
    await expect(head.locator('.party-time')).toHaveAttribute('aria-label', "En cours depuis moins d'1 min")
    const badge = (await head.locator('.terrain-badge').boundingBox())!
    const time = (await head.locator('.party-time').boundingBox())!
    const title = (await head.locator('.party-title').boundingBox())!
    expect(badge.y).toBeGreaterThanOrEqual(title.y + title.height)
    expect(Math.round(time.y)).toBe(Math.round(badge.y))
    expect(time.x).toBeGreaterThanOrEqual(badge.x + badge.width)
    for (const part of ['.party-title', '.terrain-badge', '.party-time']) {
      expect((await head.locator(part).boundingBox())!.height).toBeLessThan(34)
    }
    await shot(page, '05-tableau-tour1')

    // Résultat d'une partie : 13 à 7.
    await board.locator('.party-card').first().getByRole('button').first().click()
    const scoreDialog = page.getByRole('dialog', { name: 'Résultat de la partie' })
    await expect(scoreDialog.locator('.score-side.winner')).toBeVisible()
    await expect(scoreDialog.locator('.score-side.loser .score-side-points')).toHaveText('?')
    // Le score survolé s'affiche en face de l'équipe perdante.
    await scoreDialog.getByRole('button', { name: '9', exact: true }).hover()
    await expect(scoreDialog.locator('.score-side.loser .score-side-points')).toHaveText('9')
    // Les 13 scores (0 à 12) tiennent sur une seule ligne.
    const scoreTops = await page
      .locator('.score-button')
      .evaluateAll((buttons) => buttons.map((button) => Math.round(button.getBoundingClientRect().top)))
    expect(scoreTops).toHaveLength(13)
    expect(new Set(scoreTops).size).toBe(1)
    await shot(page, '06-saisie-score')
    await page.getByRole('dialog').getByRole('button', { name: '7', exact: true }).click()
    await expect(board.locator('.party-card').first().locator('.party-team.winner')).toHaveCount(1)
    // Partie terminée : les points dans leur case, la durée en haut, et toujours « contre » entre les équipes.
    const finishedCard = board.locator('.party-card').first()
    await expect(finishedCard.locator('.party-points')).toHaveText(['13 points', '7 points'])
    await expect(finishedCard.locator('.party-time')).toHaveAttribute('aria-label', "Durée de la partie : moins d'1 min")
    await expect(finishedCard.locator('.party-versus')).toHaveText('contre')
    // Un clic sur le résultat ouvre la correction, comme pour la saisie.
    await finishedCard.locator('.party-team.loser').click()
    await expect(page.getByRole('dialog', { name: 'Corriger le résultat' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    // La gagnante ressort en doré, la perdante reste gris perle.
    await expect(finishedCard.locator('.party-team.winner')).toHaveCSS('background-color', 'rgb(253, 240, 196)')
    await expect(finishedCard.locator('.party-team.loser')).toHaveCSS('background-color', 'rgb(233, 236, 236)')
    await expect(board.locator('.party-card').nth(1).locator('.party-time')).toHaveAttribute('aria-label', /^En cours/)
    // Le crayon reste en haut à droite de la carte.
    const cardBox = (await finishedCard.boundingBox())!
    const pencil = (await finishedCard.locator('.party-correct').boundingBox())!
    expect(pencil.x + pencil.width).toBeGreaterThan(cardBox.x + cardBox.width - 16)
    expect(pencil.y).toBeLessThan(cardBox.y + 16)

    // Annuler puis rétablir.
    await page.getByRole('button', { name: 'Annuler la dernière action' }).click()
    await expect(board.locator('.party-team.winner')).toHaveCount(0)
    await page.getByRole('button', { name: "Rétablir l'action annulée" }).click()
    await expect(board.locator('.party-team.winner')).toHaveCount(1)

    // Dernière partie du tour : rien n'est tiré d'avance, l'organisateur lance le tour suivant.
    await board.locator('.party-card').nth(1).getByRole('button').last().click()
    await page.getByRole('dialog').getByRole('button', { name: '12', exact: true }).click()
    const nextRound = board.getByRole('region', { name: 'Tour numéro 1 terminé' })
    await expect(nextRound).toBeVisible()
    await expect(board.locator('.round-row')).toHaveCount(1)
    await expect(board.locator('.board-toolbar')).not.toContainText("Cliquez sur l'équipe gagnante")
    await shot(page, '06b-tour-termine')
    await nextRound.getByRole('button', { name: 'Tirer le tour n°2' }).click()
    await expect(nextRound).toHaveCount(0)
    await expect(board.locator('.round-row')).toHaveCount(2)
    await expect(board.locator('.round-row').nth(1).locator('.party-card')).toHaveCount(2)
    await shot(page, '07-tableau-tour2')

    // Chaque tour tient sur une ligne : ses parties sont alignées à la même hauteur.
    const tops = await board
      .locator('.round-row')
      .first()
      .locator('.party-card, .bye-card')
      .evaluateAll((cards) => cards.map((card) => Math.round(card.getBoundingClientRect().top)))
    expect(new Set(tops).size).toBe(1)
    // Toutes les équipes d'un tour ont la même hauteur, partie en cours, terminée ou équipe exemptée,
    // même quand les noms d'une seule équipe passent à la ligne.
    for (const row of await board.locator('.round-row').all()) {
      const longest = row.locator('.party-team-players').first()
      const names = await longest.innerText()
      await longest.evaluate((element) => (element.textContent = 'Jean-Christophe DESCHAMPS-LEFEBVRE, Marie-Antoinette DE LA FONTAINE'))
      const heights = await row
        .locator('.party-team')
        .evaluateAll((teams) => teams.map((team) => Math.round(team.getBoundingClientRect().height)))
      expect(heights).toHaveLength(5)
      expect(heights[0]).toBeGreaterThan(70)
      expect(new Set(heights).size).toBe(1)
      await longest.evaluate((element, text) => (element.textContent = text), names)
    }

    // Ctrl + molette zoome, puis cliquer-glisser déplace la surface en X et en Y sans valider de partie.
    const viewport = board.locator('.board-viewport')
    const box = (await viewport.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.keyboard.down('Control')
    for (let notch = 0; notch < 8; notch++) await page.mouse.wheel(0, -100)
    await page.keyboard.up('Control')
    await expect(page.locator('.zoom-label')).toHaveText('200%')
    await viewport.evaluate((element) => element.scrollTo(0, 0))
    await page.mouse.move(box.x + box.width - 80, box.y + box.height - 120)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width - 380, box.y + box.height - 320, { steps: 10 })
    await page.mouse.up()
    const scrolled = await viewport.evaluate((element) => ({ left: element.scrollLeft, top: element.scrollTop }))
    expect(scrolled.left).toBeGreaterThan(250)
    expect(scrolled.top).toBeGreaterThan(150)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await shot(page, '07b-tableau-zoom-deplace')
    await page.getByRole('button', { name: 'Recentrer' }).click()
    await expect(page.locator('.zoom-label')).toHaveText('100%')
    await expect.poll(() => viewport.evaluate((element) => element.scrollLeft + element.scrollTop)).toBe(0)

    // Page des équipes pendant le concours : parties en cours, puis la partie d'une équipe choisie.
    const firstWinner = await board.locator('.round-row').first().locator('.party-team.winner .party-team-name').first().innerText()
    const viewSwitch = page.getByRole('group', { name: 'Affichage' })
    await expect(viewSwitch.getByRole('button', { name: 'Tableau', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await viewSwitch.getByRole('button', { name: 'Participants', exact: true }).click()
    await expect(viewSwitch.getByRole('button', { name: 'Participants', exact: true })).toHaveAttribute('aria-pressed', 'true')
    // La vue affichée est soulignée de vert menthe ; l'autre ne l'est pas.
    await expect(viewSwitch.getByRole('button', { name: 'Participants', exact: true })).toHaveCSS('box-shadow', /rgb\(43, 221, 170\)/)
    await expect(viewSwitch.getByRole('button', { name: 'Tableau', exact: true })).not.toHaveCSS('box-shadow', /rgb\(43, 221, 170\)/)
    const mainPanel = page.locator('.main-panel')
    await expect(mainPanel.locator('.party-row')).toHaveCount(2)
    // Les deux équipes d'une partie sont sur la même ligne.
    const sides = await mainPanel
      .locator('.party-row')
      .first()
      .locator('.party-team')
      .evaluateAll((teams) => teams.map((team) => Math.round(team.getBoundingClientRect().top)))
    expect(new Set(sides).size).toBe(1)
    // La durée tient dans la colonne « Partie N », sans toucher la première équipe.
    const rowTime = (await mainPanel.locator('.party-row').first().locator('.party-time').boundingBox())!
    const rowTeam = (await mainPanel.locator('.party-row').first().locator('.party-team').first().boundingBox())!
    expect(rowTime.x + rowTime.width).toBeLessThanOrEqual(rowTeam.x)
    await shot(page, '07c-equipes-en-cours')
    const playing = await mainPanel.locator('.party-row').first().locator('.party-team-name').first().innerText()
    const playingId = playing.replace(/\D/g, '')
    await page.locator('.team-row').filter({ hasText: playing }).click()
    // Fiche de l'équipe : ses chiffres, sa partie en cours et ses résultats.
    const sheet = page.getByRole('region', { name: `Équipe n°${playingId}` })
    await expect(sheet.locator('.team-figures dt')).toHaveText(['Classement', 'Victoires', 'Défaites', 'Différence'])
    await expect(page.getByRole('heading', { name: 'Partie en cours', exact: true })).toBeVisible()
    await expect(mainPanel.locator('.result-row')).toHaveCount(1)
    await expect(mainPanel.locator('.party-row')).toHaveCount(1)
    await page.getByRole('button', { name: 'Toutes les parties' }).click()
    await expect(mainPanel.locator('.party-row')).toHaveCount(2)

    // Correction : la partie du tour 1 se retrouve par son équipe, et le résultat se change sans rien annuler.
    await page.locator('.team-row').filter({ hasText: firstWinner }).click()
    // Elle peut être exemptée au tour 2 : on prend sa partie du tour 1.
    const old = mainPanel.locator('.result-row').filter({ hasText: 'Tour 1 · Partie' })
    await expect(old).toHaveCount(1)
    await expect(old.locator('.result-outcome')).toHaveText('Gagnée')
    await page.getByRole('button', { name: /^Corriger la partie \d+ du tour 1 : Gagnée 13 à \d+$/ }).click()
    const correction = page.getByRole('dialog', { name: 'Corriger le résultat' })
    await expect(correction.locator('.score-button.current')).toHaveCount(1)
    const loserBefore = await correction.locator('.score-side.loser .score-side-name').innerText()
    // Un clic sur l'autre équipe la désigne gagnante ; les équipes restent à leur place.
    await expect(correction).toContainText('Qui a gagné ?')
    const places = await correction.locator('.score-side-name').allInnerTexts()
    await correction.locator('.score-side.loser').click()
    await expect(correction.locator('.score-side.winner .score-side-name')).toHaveText(loserBefore)
    await expect(correction.locator('.score-side.loser .score-side-points')).toHaveText('?')
    expect(await correction.locator('.score-side-name').allInnerTexts()).toEqual(places)
    await shot(page, '07d-correction')
    await correction.getByRole('button', { name: '4', exact: true }).click()
    await expect(old.locator('.result-outcome')).toHaveText('Perdue')
    await expect(old.locator('.result-points')).toHaveText('4 à 13')
    await expect(old.locator('.result-opponent-name')).toHaveText(loserBefore)
    await shot(page, '07e-equipe-choisie')
    await page.getByRole('button', { name: 'Annuler la dernière action' }).click()
    await expect(old.locator('.result-outcome')).toHaveText('Gagnée')

    // Équipe en retard : un nom déjà pris garde le formulaire ouvert, puis elle joue contre l'équipe exemptée.
    await page.getByRole('button', { name: 'Équipe en retard' }).click()
    const late = page.getByRole('dialog', { name: 'Inscrire une équipe en retard' })
    await expect(late).toContainText('est exemptée')
    await late.getByLabel('Joueur n°1').fill('Alice Martin')
    await late.getByRole('button', { name: 'Jouer tout de suite' }).click()
    await page.getByRole('dialog').getByRole('button', { name: "D'accord" }).click()
    await expect(page.getByRole('dialog')).toHaveCount(1)
    await expect(late).toBeVisible()
    await late.getByLabel('Joueur n°1').fill('Zoé Retard')
    await late.getByLabel('Joueur n°2').fill('Yves Retard')
    await shot(page, '07f-equipe-en-retard')
    await late.getByRole('button', { name: 'Jouer tout de suite' }).click()
    await expect(page.getByRole('dialog')).toContainText("le numéro de l'équipe est 6")
    await okay(page)
    await page.getByRole('button', { name: 'Toutes les parties' }).click()
    await expect(mainPanel.locator('.party-row')).toHaveCount(3)
    await expect(mainPanel.locator('.party-row').last()).toContainText('Zoé Retard')

    // Abandon : l'adversaire gagne la partie en cours 13 à 6, l'équipe est signalée.
    await page.locator('.team-row').filter({ hasText: 'Zoé Retard' }).click()
    await page.getByRole('button', { name: "Abandon de l'équipe" }).click()
    const withdraw = page.getByRole('dialog', { name: "L'équipe n°6 abandonne ?" })
    await expect(withdraw).toContainText('gagne la partie en cours 13 à 6')
    await shot(page, '07g-abandon')
    await withdraw.getByRole('button', { name: 'Oui' }).click()
    await expect(page.locator('.team-row.withdrawn')).toContainText('Abandon')
    await expect(page.getByRole('button', { name: "Abandon de l'équipe" })).toHaveCount(0)
    // Sa partie perdue d'office, et le tour 1 manqué.
    await expect(mainPanel.locator('.result-points')).toHaveText(['6 à 13', '6 à 13'])
    await expect(mainPanel.locator('.result-row').last()).toContainText('Arrivée en retard : tour manqué')
    await shot(page, '07h-equipe-abandon')
    await page.getByRole('group', { name: 'Affichage' }).getByRole('button', { name: 'Tableau', exact: true }).click()
    await shot(page, '07i-tableau-corriger')
    await page.getByRole('group', { name: 'Affichage' }).getByRole('button', { name: 'Participants', exact: true }).click()
    // Retour à la situation d'avant : l'abandon puis l'inscription sont annulés.
    await page.getByRole('button', { name: 'Annuler la dernière action' }).click()
    await expect(page.locator('.team-row.withdrawn')).toHaveCount(0)
    await page.getByRole('button', { name: 'Annuler la dernière action' }).click()
    await expect(page.locator('.team-row')).toHaveCount(5)
    await expect(mainPanel.locator('.party-row')).toHaveCount(2)

    // Écran public des parties lancées.
    await page.getByRole('button', { name: 'Écran public' }).click()
    const publicChoice = page.getByRole('dialog', { name: 'Écran public' })
    await shot(page, '08a-choix-ecran-public')
    const [publicWindow] = await Promise.all([
      app.waitForEvent('window'),
      publicChoice.getByRole('button', { name: 'Parties en cours' }).click()
    ])
    await fitWindows(app)
    await expect(publicWindow.locator('.confrontation')).toHaveCount(2)
    await shot(publicWindow, '08-ecran-public-parties')
    await publicWindow.close()
    // Le même écran, joueur par joueur.
    await page.getByRole('button', { name: 'Écran public' }).click()
    await publicChoice.getByRole('button', { name: 'Par joueur' }).click()
    const [playersWindow] = await Promise.all([
      app.waitForEvent('window'),
      publicChoice.getByRole('button', { name: 'Parties en cours' }).click()
    ])
    await fitWindows(app)
    await expect(playersWindow.locator('.player-line')).toHaveCount(8)
    await shot(playersWindow, '08b-ecran-public-joueurs')
    await playersWindow.close()

    // Aperçu d'impression du classement par équipes.
    const [printWindow] = await Promise.all([
      app.waitForEvent('window'),
      (async () => {
        await page.getByRole('button', { name: 'Imprimer' }).click()
        await expect(page.getByRole('dialog').locator('.choice-tile')).toHaveCount(2)
        await shot(page, '09a-choix-impression')
        await page.getByRole('dialog').getByRole('button', { name: 'Classement' }).click()
      })()
    ])
    await fitWindows(app)
    await expect(printWindow.getByRole('heading', { name: 'Classement par équipes' })).toBeVisible()
    await expect(printWindow.locator('.sheet-details')).toHaveText('5 équipes classées')
    await shot(printWindow, '09-apercu-impression')
    await printWindow.close()

    // Feuille des rencontres : une ligne par partie, et l'index « équipe → partie ».
    const [sheetWindow] = await Promise.all([
      app.waitForEvent('window'),
      (async () => {
        await page.getByRole('button', { name: 'Imprimer' }).click()
        await page.getByRole('dialog').locator('.choice-tile').first().click()
      })()
    ])
    await fitWindows(app)
    await expect(sheetWindow.getByRole('heading', { level: 1 })).toHaveText(/^Tour numéro \d+$/)
    await expect(sheetWindow.locator('.sheet-party')).toHaveCount(2)
    await expect(sheetWindow.locator('.sheet-party').first()).toContainText(/Partie \d+Terrain \d+Équipe n°\d+.+contreÉquipe n°\d+/)
    await expect(sheetWindow.locator('.sheet-lookup li')).toHaveCount(4)
    await expect(sheetWindow.locator('.sheet-bye')).toContainText('exemptée ce tour-ci')
    await shot(sheetWindow, '09b-feuille-rencontres')
    await sheetWindow.close()

    // Au milieu d'un tour commencé, le concours ne peut pas être terminé.
    await mainPanel.locator('.party-row').first().getByRole('button').first().click()
    await page.getByRole('dialog').getByRole('button', { name: '5', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Terminer le concours' })).toBeDisabled()
    await expect(page.locator('.aside-action')).toContainText('Encore 1 partie(s) à jouer dans ce tour')
    await shot(page, '09b-fin-bloquee')
    await page.getByRole('button', { name: 'Annuler la dernière action' }).click()
    await expect(page.getByRole('button', { name: 'Terminer le concours' })).toBeEnabled()

    // Fin du concours : le tour 2 tiré mais pas commencé est retiré, le classement s'affiche.
    await page.getByRole('button', { name: 'Terminer le concours' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Oui' }).click()
    await expect(page.locator('.contest-pane .pane-tag')).toHaveText('Terminé')
    await expect(page.locator('.contest-pane .meta')).toHaveText('5 équipes')
    await page.getByRole('group', { name: 'Affichage' }).getByRole('button', { name: 'Tableau', exact: true }).click()
    await expect(page.locator('.board .round-row')).toHaveCount(1)
    await expect(page.locator('.ranking-table tbody tr')).toHaveCount(5)
    await shot(page, '10-classement-final')

    // Les données survivent à un redémarrage.
    await app.close()
    ;({ app, page } = await launch(userData))
    await expect(page.locator('.contest-pane')).toHaveCount(1)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    // Accueil : concours terminé, donc pas de carte « en cours » ; la liste dit qui a gagné.
    await expect(page.getByRole('button', { name: 'Créer un nouveau concours' })).toBeVisible()
    await expect(page.locator('.live-contest')).toHaveCount(0)
    await expect(page.locator('.contest-row')).toHaveCount(1)
    await expect(page.locator('.contest-row')).toContainText('Terminé')
    await expect(page.locator('.contest-row')).toContainText('Vainqueur : Équipe n°')
    await shot(page, '11-accueil-avec-concours')
    await page.locator('.contest-pane').click()
    await expect(page.locator('.ranking-table tbody tr')).toHaveCount(5)
    // Chaque concours garde sa corbeille ; « Tableau de bord » ramène à l'accueil.
    await expect(page.locator('.contest-pane').getByRole('button', { name: /^Supprimer « / })).toBeVisible()
    await page.locator('.sidebar').getByRole('button', { name: 'Tableau de bord' }).click()
    await expect(page.getByRole('heading', { name: 'Bonjour !' })).toBeVisible()
    await app.close()
  } finally {
    rmSync(userData, { recursive: true, force: true })
  }
})

test('compte facultatif sur ordinateur : connexion gardée, copie en ligne et reprise', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'pm-compte-'))
  const api = new FakeCloudApi()
  const agents = new Set<string>()
  const origins = new Set<string>()
  // La vraie connexion est un cookie : l'application doit le garder et le renvoyer.
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(chunk as Buffer)
    agents.add(request.headers['user-agent'] ?? '')
    origins.add(request.headers.origin ?? '')
    for (const [name, value] of Object.entries(FakeCloudApi.headers(request.headers.origin))) response.setHeader(name, value)
    if (request.method === 'OPTIONS') return void response.writeHead(204).end()
    api.session = /session=club/.test(request.headers.cookie ?? '') ? 'club@exemple.fr' : null
    const { status, data } = api.handle(request.method!, request.url!, FakeCloudApi.body(Buffer.concat(chunks), request.headers['content-encoding']))
    const cookie = request.url === '/auth/sign-in/email' && status === 200 ? 'session=club; Max-Age=2592000' : request.url === '/auth/sign-out' ? 'session=; Max-Age=0' : null
    if (cookie) response.setHeader('Set-Cookie', `${cookie}; Path=/; HttpOnly; SameSite=Lax`)
    response.writeHead(status, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(data))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const env = { PM_API_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }
  const account = (page: Page) => page.getByRole('region', { name: 'Mon compte' })
  try {
    let { app, page } = await launch(userData, env)
    await page.evaluate(() => {
      localStorage.setItem('pedtanca:analytics', 'denied')
      localStorage.setItem('pedtanca:welcome-seen', '1')
    })
    await page.reload()
    await page.locator('.sidebar').getByRole('button', { name: 'Se connecter' }).click()
    expect(api.calls).toEqual([])
    await account(page).getByLabel('Adresse e-mail').fill('club@exemple.fr')
    await account(page).getByLabel('Mot de passe', { exact: true }).fill('une-boule-pres-du-but')
    await account(page).getByRole('button', { name: 'Se connecter' }).click()
    await expect(account(page).getByRole('status')).toContainText('Vos concours sont enregistrés en ligne.')
    await shot(page, 'compte-ordinateur')
    expect([...agents]).toEqual([expect.stringMatching(/^Concors\/\d+\.\d+\.\d+ \((Windows|Macintosh|Linux)\)$/)])
    expect([...origins]).toEqual(['http://127.0.0.1:4321'])
    expect(readFileSync(join(userData, 'compte.json'), 'utf8')).not.toContain('boule')

    const result = await page.evaluate<{ ok: boolean }>(`window.pm.createContest('Concours du club', {
      discipline: 'PETANQUE', course: 'FRAMING_NO_LIMIT', composition: 'SELECTION', formation: 'ONE_ON_ONE'
    })`)
    expect(result.ok).toBe(true)
    await expect.poll(() => api.contests.size).toBe(1)
    await expect(account(page).getByRole('status')).toContainText('Vos concours sont enregistrés en ligne.')

    // Suivi sur téléphone, puis l'affiche dans sa propre fenêtre.
    await page.locator('.contest-pane-open').click()
    await page.getByRole('button', { name: 'Suivi sur téléphone' }).click()
    await page.getByRole('button', { name: 'Activer le suivi' }).click()
    await expect(page.getByRole('img', { name: 'QR code du suivi sur téléphone' })).toBeVisible()
    await expect.poll(() => [...api.follows.values()]).toMatchObject([{ noms: false, revision: 1 }])
    const [sheet] = await Promise.all([app.waitForEvent('window'), page.getByRole('button', { name: "Imprimer l'affiche" }).click()])
    await expect(sheet.locator('.sheet-follow .qr-code')).toBeVisible()
    await shot(sheet, 'suivi-affiche-ordinateur')
    await app.close()

    // Au lancement suivant : toujours connecté. Un concours perdu sur l'ordinateur revient du compte.
    rmSync(join(userData, 'contests'), { recursive: true })
    ;({ app, page } = await launch(userData, env))
    await expect(page.locator('.contest-pane')).toHaveText(/Concours du club/)
    await expect(page.locator('.contest-pane')).toContainText('Enregistré en ligne')
    await expect(page.locator('.sidebar').getByRole('button', { name: /^Connecté en tant que .* Enregistré en ligne$/ })).toBeVisible()
    await page.getByRole('button', { name: 'Paramètres' }).click()
    await account(page).getByRole('button', { name: 'Se déconnecter' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Oui' }).click()
    await expect(account(page).getByLabel('Adresse e-mail')).toBeVisible()
    await expect(page.locator('.contest-pane')).toHaveCount(1)
    await app.close()
  } finally {
    server.close()
    rmSync(userData, { recursive: true, force: true })
  }
})
