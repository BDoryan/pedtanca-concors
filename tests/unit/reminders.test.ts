import { describe, expect, it } from 'vitest'
import { createContestFile, dispatch, type ContestAction, type ContestFile } from '../../src/engine'
import { nextReminder, remember, type ReminderMemory } from '../../src/shared/reminders'

const START = Date.UTC(2026, 11, 1, 9)
const day = (count: number) => new Date(START + count * 24 * 60 * 60 * 1000)

function contest(...actions: ContestAction[]): ContestFile {
  const file = createContestFile({
    id: crypto.randomUUID(),
    name: 'Concours du club',
    configuration: { discipline: 'PETANQUE', course: 'FRAMING_NO_LIMIT', composition: 'SELECTION', formation: 'ONE_ON_ONE' },
    now: day(0)
  })
  return actions.reduce((current, action) => dispatch(current, action, day(0)), file)
}
const teams: ContestAction[] = ['Anna', 'Bruno', 'Chloé', 'Denis'].map((name) => ({ type: 'addTeam', players: [name] }))
const open = contest(...teams)
const finished = contest(...teams, { type: 'start', seed: 1 }, { type: 'finish' })
const tried = contest({ type: 'simulate', count: 4, seed: 1 }, { type: 'start', seed: 1 }, { type: 'finish' })

describe("rappels de l'accueil", () => {
  it('ne dit rien au début, ni après un simple essai', () => {
    expect(nextReminder([], false, {}, day(40))).toBeNull()
    expect(nextReminder([finished], false, {}, day(1))).toBeNull()
    expect(nextReminder([tried], false, {}, day(40))).toBeNull()
  })

  it('présente le compte, puis propose de partager une semaine plus tard au plus tôt', () => {
    expect(nextReminder([finished], false, {}, day(3))).toBe('account')
    const memory = remember({}, 'account', day(3))
    expect(nextReminder([finished], false, memory, day(9))).toBeNull()
    expect(nextReminder([finished], false, memory, day(11))).toBe('share')
  })

  it('connecté : le compte n’est plus proposé ; le partage attend un concours terminé', () => {
    expect(nextReminder([finished], true, {}, day(3))).toBeNull()
    expect(nextReminder([finished], true, {}, day(11))).toBe('share')
    expect(nextReminder([open], true, {}, day(11))).toBeNull()
  })

  it('jamais un jour de concours', () => {
    const today = { ...open, updatedAt: day(20).toISOString() }
    expect(nextReminder([finished, today], false, {}, day(20.5))).toBeNull()
    expect(nextReminder([finished, today], false, {}, day(22))).toBe('account')
  })

  it('trois fois au plus, à un mois d’intervalle, et plus jamais après un partage', () => {
    let memory: ReminderMemory = {}
    const shown: number[] = []
    for (let at = 0; at < 400; at++) {
      if (nextReminder([finished], true, memory, day(at)) !== 'share') continue
      shown.push(at)
      memory = remember(memory, 'share', day(at))
    }
    expect(shown).toEqual([10, 40, 70])
    expect(nextReminder([finished], true, { share: { times: 1, last: day(10).toISOString(), done: true } }, day(200))).toBeNull()
  })
})
