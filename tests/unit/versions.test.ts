import { describe, expect, it } from 'vitest'
import { moreAdvanced, progress } from '../../src/shared/versions'
import { apply, withTeams } from '../engine/helpers'
import { replay } from '../../src/engine'

describe('laquelle de deux versions est la plus avancée', () => {
  const four = withTeams(4)
  const started = apply(four, { type: 'start', seed: 1 })
  const party = replay(started).rounds[0]!.parties[0]!
  const scored = apply(started, { type: 'setResult', partyId: party.id, winner: party.teamA, loserScore: 5, seed: 2 })
  const finished = apply(started, { type: 'finish' })

  it("suit l'étape, puis les résultats, puis les inscrits", () => {
    expect(moreAdvanced(withTeams(6), four)).toBe('first')
    // Commencé avec 4 équipes, c'est plus avancé que 6 inscrits.
    expect(moreAdvanced(withTeams(6), started)).toBe('second')
    expect(moreAdvanced(scored, started)).toBe('first')
    expect(progress(scored).results).toBe(1)
    expect(moreAdvanced(scored, finished)).toBe('second')
  })

  it('ne conseille rien quand elles se valent', () => {
    expect(moreAdvanced(four, withTeams(4))).toBeNull()
  })
})
