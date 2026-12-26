import { describe, expect, it } from 'vitest'
import { bugReportUrl } from '../../src/shared/bugReport'

const fields = (url: string) => Object.fromEntries(new URL(url).searchParams)

describe('formulaire « Un problème ? Une idée ? »', () => {
  it('ouvre le site avec la version, l’appareil et le type de concours', () => {
    const url = bugReportUrl({ version: '3.7.0', device: 'windows', screen: '1440 × 900', contest: 'Doublette, 12 équipes' })
    expect(url.startsWith('https://www.pedtanca.fr/signaler/?')).toBe(true)
    expect(fields(url)).toEqual({ version: '3.7.0', appareil: 'Ordinateur Windows, application, écran 1440 × 900', concours: 'Doublette, 12 équipes' })
  })

  it.each([
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36 Edg/140.0', 'Windows, navigateur Edge'],
    ['Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0', 'Linux, navigateur Firefox'],
    ['Mozilla/5.0 (Linux; Android 15; K) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36', 'Android, navigateur Chrome'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1', 'iPhone, navigateur Safari'],
    ['inconnu', 'navigateur web']
  ])('reconnaît le navigateur : %s', (agent, expected) => {
    expect(fields(bugReportUrl({ version: '3.7.0', device: 'web', agent, screen: '390 × 844' })).appareil).toBe(`${expected}, écran 390 × 844`)
  })
})
