import { pointsDifference, type ContestState } from '@engine/index'
import { t } from '@shared/i18n'
import { formatDifference } from '../lib/format'
import { defaultGroup, rankingRows, type Group } from '../lib/groups'
import { Num } from './ui'

/** Classement par équipe ou par joueur (ContestRanking) : #, joueurs, victoires, défaites, différence de points. */
export function RankingTable({ state, group = defaultGroup(state), big = false }: { state: ContestState; group?: Group; big?: boolean }) {
  return (
    <table className={`ranking-table${big ? ' big' : ''}`}>
      <thead>
        <tr>
          <th className="position">#</th>
          <th className="name">{t('username')}</th>
          <th>{t('wins')}</th>
          <th>{t('loses')}</th>
          <th>{t('points')}</th>
        </tr>
      </thead>
      <tbody>
        {rankingRows(state, group).map((rank) => {
          const difference = pointsDifference(rank.stats)
          return (
            <tr key={rank.key}>
              <td className="position">
                <Num value={rank.position} size={big ? 54 : 34} />
                <span className="sr-only">{rank.position}</span>
              </td>
              <td className="name">
                <span className="team-name">{rank.name}</span>
                {rank.detail && <span className="team-players"> — {rank.detail}</span>}
                {rank.withdrawn && <span className="badge neutral">{t('team_withdrawn')}</span>}
              </td>
              <td>{rank.stats.wins}</td>
              <td>{rank.stats.losses}</td>
              <td className={difference > 0 ? 'positive' : difference < 0 ? 'negative' : undefined}>
                {formatDifference(difference)}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
