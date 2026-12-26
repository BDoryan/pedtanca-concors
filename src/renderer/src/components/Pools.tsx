import { bracketsOf, championOf, hasWithdrawn, isEliminated, poolStanding, type ContestState } from '@engine/index'
import { t } from '@shared/i18n'
import { playersOf, teamLabel } from '../lib/format'

/** Situation d'une équipe dans sa poule, en un mot ; vide tant que rien n'est joué. */
function standingOf(state: ContestState, pool: number, teamId: number): { text: string; tone: string } | null {
  const { first, second, out } = poolStanding(state, pool)
  if (teamId === first) return { text: t('pool_first'), tone: 'qualified' }
  if (teamId === second) return { text: t('pool_second'), tone: 'qualified' }
  if (!out.includes(teamId)) return null
  return state.configuration.consolation ? { text: t('pool_consolation'), tone: 'out' } : { text: t('pool_out'), tone: 'out' }
}

/** Composition des poules, avec les équipes qualifiées au fur et à mesure. */
export function PoolsOverview({ state, showPlayers }: { state: ContestState; showPlayers: boolean }) {
  return (
    <section className="round-row pools" aria-labelledby="pools-title">
      <header className="round-header">
        <h2 id="pools-title" className="round-title">
          {t('pools_title')}
        </h2>
        <span className="round-progress">{t('pools_rule')}</span>
      </header>
      <div className="pool-grid">
        {state.pools.map((teams, index) => (
          <article key={index} className="pool-card card" aria-label={t('pool', { number: index + 1 })}>
            <h3>{t('pool', { number: index + 1 })}</h3>
            <ul>
              {teams.map((id) => {
                const standing = standingOf(state, index + 1, id)
                const team = state.teams.find((entry) => entry.id === id)
                return (
                  <li key={id} className={standing?.tone}>
                    <span className="pool-team">
                      <strong>{teamLabel(state, id)}</strong>
                      {showPlayers && <span className="pool-players">{playersOf(state, id)}</span>}
                    </span>
                    {team && hasWithdrawn(team) ? (
                      <span className="pool-status">{t('team_withdrawn')}</span>
                    ) : (
                      standing && <span className="pool-status">{standing.text}</span>
                    )}
                  </li>
                )
              })}
            </ul>
          </article>
        ))}
      </div>
    </section>
  )
}

/** Pourquoi une équipe n'a pas de partie en ce moment, dans un concours avec poules. */
export function poolIdleText(state: ContestState, teamId: number): string {
  if (bracketsOf(state).some((bracket) => championOf(state, bracket) === teamId)) return t('pool_idle_champion')
  if (isEliminated(state, teamId)) return t('pool_idle_out')
  const first = state.pools.some((_, index) => poolStanding(state, index + 1).first === teamId)
  return t(first && state.rounds.length <= 3 ? 'pool_idle_qualified' : 'team_no_party')
}
