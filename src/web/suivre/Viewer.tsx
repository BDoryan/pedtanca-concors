import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  faArrowUpFromBracket,
  faBell,
  faCheck,
  faChevronLeft,
  faChevronRight,
  faMagnifyingGlass,
  faWifi
} from '@fortawesome/free-solid-svg-icons'
import {
  entersPlayers,
  isEditable,
  pointsDifference,
  replay,
  teamsOfEntry,
  type ContestState,
  type Party,
  type Team
} from '@engine/index'
import { followable, showsPlayers, situationOf } from '@shared/following'
import { entryLabel, formatDifference, partyPlace, playersOf, stepLabel, teamLabel, turnLabel } from '@shared/format'
import { t } from '@shared/i18n'
import logo from '@renderer/assets/brand/concors/logo-compact-blanc.svg'
import { Icon } from '@renderer/components/ui'
import { defaultGroup, rankingRows } from '@renderer/lib/groups'
import { readContest, subscribe, type PublicView } from './api'
import { MAX_TEAMS, readChoice, saveChoice } from './choice'
import { askSubscription, currentSubscription, notificationSupport } from './notifications'

const REFRESH = 20_000

type Problem = 'stopped' | 'outdated'
interface Live {
  view: PublicView | null
  problem: Problem | null
  offline: boolean
}

/** Relit le concours régulièrement, seulement quand la page est visible. */
function useLiveContest(code: string): Live {
  const [live, setLive] = useState<Live>({ view: null, problem: null, offline: false })
  const known = useRef<string | null>(null)
  useEffect(() => {
    if (!code) return
    let active = true
    let running = false
    const refresh = async () => {
      if (running || document.visibilityState !== 'visible') return
      running = true
      const answer = await readContest(code, known.current)
      running = false
      if (!active) return
      if (answer.kind === 'view') known.current = answer.view.version
      setLive((current) => {
        if (answer.kind === 'view') return { view: answer.view, problem: null, offline: false }
        if (answer.kind === 'same') return { ...current, offline: false }
        if (answer.kind === 'offline') return { ...current, offline: true }
        known.current = null
        return { view: null, problem: answer.kind, offline: false }
      })
    }
    const now = () => void refresh()
    now()
    const timer = setInterval(now, REFRESH)
    document.addEventListener('visibilitychange', now)
    window.addEventListener('online', now)
    // Une notification vient d'arriver : la page suit tout de suite.
    navigator.serviceWorker?.addEventListener('message', now)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', now)
      window.removeEventListener('online', now)
      navigator.serviceWorker?.removeEventListener('message', now)
    }
  }, [code])
  return live
}

function Message({ title, text }: { title: string; text?: string }) {
  return (
    <main className="viewer-message">
      <h1>{title}</h1>
      {text && <p>{text}</p>}
    </main>
  )
}

function Header({ children }: { children?: ReactNode }) {
  return (
    <header className="viewer-header">
      <img src={logo} alt={t('app_name')} />
      {children}
    </header>
  )
}

/** « Équipe » ou « joueur » : à la mêlée tournante, on suit une personne. */
const wording = (state: ContestState): 'teams' | 'players' => (entersPlayers(state) ? 'players' : 'teams')

/** Liste des équipes à suivre, avec une recherche par numéro ou par nom. */
function Chooser({ state, names, chosen, onDone }: { state: ContestState; names: boolean; chosen: number[]; onDone: (teams: number[]) => void }) {
  const [teams, setTeams] = useState(chosen)
  const [search, setSearch] = useState('')
  const kind = wording(state)
  const text = search.trim().toLowerCase()
  const shown = showsPlayers(state, names) && kind === 'teams'
  const entries = [...followable(state)]
    .sort((a, b) => a.id - b.id)
    .filter((entry) => {
      if (text === '') return true
      // Un nombre désigne d'abord un numéro : « 1 » ne doit pas proposer les équipes 10 à 19 avant la 1.
      if (/^\d+$/.test(text)) return String(entry.id).startsWith(text)
      return entryLabel(state, entry).toLowerCase().includes(text) || (shown && entry.players.join(' ').toLowerCase().includes(text))
    })
  const toggle = (id: number) =>
    setTeams((current) => (current.includes(id) ? current.filter((team) => team !== id) : current.length < MAX_TEAMS ? [...current, id] : current))
  return (
    <main className="viewer-chooser">
      <h1>{t(`viewer_choose_title_${kind}`)}</h1>
      <label className="viewer-search">
        <Icon icon={faMagnifyingGlass} size={18} />
        <input
          type="search"
          placeholder={t(`viewer_choose_search_${kind}`)}
          aria-label={t(`viewer_choose_search_${kind}`)}
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
        />
      </label>
      {entries.length === 0 && <p className="viewer-empty">{t('viewer_choose_none')}</p>}
      <ul className="viewer-choices">
        {entries.map((entry) => {
          const checked = teams.includes(entry.id)
          return (
            <li key={entry.id}>
              <button type="button" aria-pressed={checked} onClick={() => toggle(entry.id)}>
                <span>
                  <strong>{entryLabel(state, entry)}</strong>
                  {shown && <span>{entry.players.join(', ')}</span>}
                </span>
                <span className="viewer-check" aria-hidden="true">
                  {checked && <Icon icon={faCheck} size={16} />}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      <div className="viewer-bottom">
        {teams.length >= MAX_TEAMS && <p>{t('viewer_choose_limit', { count: MAX_TEAMS })}</p>}
        <button type="button" className="viewer-button" onClick={() => onDone(teams)}>
          {t('viewer_done')}
        </button>
      </div>
    </main>
  )
}

function MyTeams({ state, names, teams, onChoose }: { state: ContestState; names: boolean; teams: Team[]; onChoose: () => void }) {
  const kind = wording(state)
  if (followable(state).length === 0) return isEditable(state.status) ? <p className="viewer-note">{t('viewer_scrum_wait')}</p> : null
  if (teams.length === 0) {
    return (
      <section className="viewer-card">
        <h2>{t(`viewer_choose_title_${kind}`)}</h2>
        <p>{t('viewer_choose_text')}</p>
        <button type="button" className="viewer-button" onClick={onChoose}>
          {t(`viewer_choose_${kind}`)}
        </button>
      </section>
    )
  }
  return (
    <section aria-labelledby="mine">
      <div className="viewer-section-head">
        <h2 id="mine">{t(kind === 'teams' ? 'viewer_my_teams' : 'viewer_my_players')}</h2>
        <button type="button" className="viewer-link" onClick={onChoose}>
          {t('viewer_change')}
        </button>
      </div>
      <ul className="viewer-mine">
        {teams.map((entry) => {
          const { title, detail } = situationOf(state, entry, names)
          return (
            <li key={entry.id} className="viewer-card">
              <span className="viewer-team">{entryLabel(state, entry)}</span>
              <strong className="viewer-situation">{title}</strong>
              {detail && <span>{detail}</span>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

interface NotificationsProps {
  code: string
  pushKey: string | null
  teams: number[]
  active: boolean
  onActive: (active: boolean) => void
}

function Notifications({ code, pushKey, teams, active, onActive }: NotificationsProps) {
  const [support, setSupport] = useState(notificationSupport)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  // À l'ouverture et à chaque changement d'équipe : l'API doit prévenir pour les équipes affichées ici.
  const wanted = teams.join()
  useEffect(() => {
    if (!active) return
    let current = true
    void (async () => {
      const subscription = await currentSubscription().catch(() => null)
      if (!current) return
      // Coupées dans les réglages du téléphone.
      if (!subscription) return onActive(false)
      await subscribe(code, subscription, wanted ? wanted.split(',').map(Number) : [])
    })()
    return () => {
      current = false
    }
  }, [active, code, wanted, onActive])

  if (!pushKey || teams.length === 0) return null
  if (support === 'none') return null
  if (support === 'iphone') {
    return (
      <section className="viewer-card">
        <h2>
          <Icon icon={faBell} size={18} /> {t('viewer_notify_iphone_title')}
        </h2>
        <ol>
          <li>
            {t('viewer_notify_iphone_share')} <Icon icon={faArrowUpFromBracket} size={16} />
          </li>
          <li>{t('viewer_notify_iphone_add')}</li>
          <li>{t('viewer_notify_iphone_open')}</li>
        </ol>
      </section>
    )
  }

  const enable = async () => {
    setBusy(true)
    setFailed(false)
    try {
      const subscription = await askSubscription(pushKey)
      setSupport(notificationSupport())
      if (subscription) {
        const done = await subscribe(code, subscription, teams)
        if (done) onActive(true)
        else setFailed(true)
      }
    } catch {
      setFailed(true)
    }
    setBusy(false)
  }

  const disable = async () => {
    setBusy(true)
    setFailed(false)
    const subscription = await currentSubscription().catch(() => null)
    const done = !subscription || (await subscribe(code, subscription, []))
    if (done) onActive(false)
    else setFailed(true)
    setBusy(false)
  }

  return (
    <section className="viewer-card">
      <h2>
        <Icon icon={active ? faCheck : faBell} size={18} /> {t(active ? 'viewer_notify_active' : 'viewer_notify_title')}
      </h2>
      <p>{t(support === 'denied' ? 'viewer_notify_denied' : active ? 'viewer_notify_active_text' : 'viewer_notify_text')}</p>
      {support === 'ready' && (
        <button type="button" className={`viewer-button${active ? ' light' : ''}`} disabled={busy} onClick={() => void (active ? disable() : enable())}>
          {t(busy ? 'viewer_notify_waiting' : active ? 'viewer_notify_off' : 'viewer_notify_on')}
        </button>
      )}
      <p className="viewer-error" role="alert">
        {failed && t('viewer_notify_failed')}
      </p>
    </section>
  )
}

function PartyRow({ state, party, number, names, mine }: { state: ContestState; party: Party; number: number; names: boolean; mine: Set<number> }) {
  const place = partyPlace(state, party)
  const terrain = party.terrain !== null ? t('terrain', { number: party.terrain }) : party.winner === null && state.terrains > 0 ? t('terrain_waiting') : ''
  const side = (team: number, points: number | null) => (
    <div className={`viewer-side${party.winner === team ? ' winner' : ''}`}>
      <span>
        <span className="viewer-side-name">
          {teamLabel(state, team)}
          {mine.has(team) && <span className="viewer-tag">{t('viewer_followed')}</span>}
        </span>
        {showsPlayers(state, names) && <span className="viewer-players">{playersOf(state, team)}</span>}
      </span>
      {points !== null && <strong className="viewer-points">{points}</strong>}
    </div>
  )
  return (
    <li className="viewer-party">
      <p className="viewer-party-head">
        <strong>{terrain || t('party_number', { number })}</strong>
        {place && <span>{place}</span>}
      </p>
      {side(party.teamA, party.pointsA)}
      {side(party.teamB, party.pointsB)}
    </li>
  )
}

function Parties({ state, names, mine }: { state: ContestState; names: boolean; mine: Set<number> }) {
  const last = state.rounds.length
  /** null : le dernier tour, même quand un nouveau est tiré. */
  const [chosen, setChosen] = useState<number | null>(null)
  const number = chosen ?? last
  const round = state.rounds[number - 1]
  if (!round) return <p className="viewer-empty">{t('viewer_no_parties')}</p>
  const go = (to: number) => setChosen(to >= last ? null : to)
  // Les équipes suivies d'abord, puis l'ordre du tirage.
  const parties = round.parties.map((party, index) => ({ party, number: index + 1 }))
  const followed = ({ party }: { party: Party }) => mine.has(party.teamA) || mine.has(party.teamB)
  return (
    <>
      <div className="viewer-rounds">
        <button type="button" aria-label={t('viewer_previous_round')} disabled={number <= 1} onClick={() => go(number - 1)}>
          <Icon icon={faChevronLeft} size={18} />
        </button>
        <h2>{turnLabel(state, number)}</h2>
        <button type="button" aria-label={t('viewer_next_round')} disabled={number >= last} onClick={() => go(number + 1)}>
          <Icon icon={faChevronRight} size={18} />
        </button>
      </div>
      <ul className="viewer-parties">
        {[...parties.filter(followed), ...parties.filter((entry) => !followed(entry))].map((entry) => (
          <PartyRow key={entry.party.id} state={state} party={entry.party} number={entry.number} names={names} mine={mine} />
        ))}
      </ul>
      {round.bye !== null && (
        <p className="viewer-note">
          {teamLabel(state, round.bye)} : {t('follow_bye').toLowerCase()}
        </p>
      )}
    </>
  )
}

function Ranking({ state, names, followed }: { state: ContestState; names: boolean; followed: Set<string> }) {
  const group = defaultGroup(state)
  if (isEditable(state.status)) return <p className="viewer-empty">{t('viewer_no_ranking')}</p>
  return (
    <ol className="viewer-ranking">
      {rankingRows(state, group).map((row) => (
        <li key={row.key}>
          <span className="viewer-position">{row.position}</span>
          <span className="viewer-rank-name">
            <span className="viewer-side-name">
              {row.name}
              {followed.has(row.name) && <span className="viewer-tag">{t('viewer_followed')}</span>}
            </span>
            {showsPlayers(state, names) && row.detail && <span className="viewer-players">{row.detail}</span>}
            {row.withdrawn && <span className="viewer-players">{t('team_withdrawn')}</span>}
          </span>
          <span className="viewer-stats">
            <strong>{t(row.stats.wins > 1 ? 'viewer_wins_many' : 'viewer_wins_one', { count: row.stats.wins })}</strong>
            <span>{formatDifference(pointsDifference(row.stats))}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}

/** Page de suivi d'un concours, pour les joueurs : lecture seule, sans compte. */
export function Viewer({ code }: { code: string }) {
  const { view, problem, offline } = useLiveContest(code)
  const [choice, setChoice] = useState(() => readChoice(code))
  const [choosing, setChoosing] = useState(false)
  const [tab, setTab] = useState<'parties' | 'ranking'>('parties')
  const file = view?.file ?? null
  const state = useMemo(() => (file ? replay(file) : null), [file])

  useEffect(() => {
    if (code) saveChoice(code, choice)
  }, [code, choice])
  useEffect(() => {
    if (state) document.title = state.name
  }, [state])
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [choosing])
  const setActive = useCallback((notifications: boolean) => setChoice((current) => ({ ...current, notifications })), [])

  if (!code || problem || !view || !file || !state) {
    const kind = !code ? 'no_code' : (problem ?? (view ? 'preparing' : null))
    return (
      <>
        <Header />
        {kind ? (
          <Message title={t(`viewer_${kind}_title`)} text={t(`viewer_${kind}_text`)} />
        ) : (
          <Message title={t(offline ? 'viewer_offline' : 'viewer_loading')} />
        )}
      </>
    )
  }

  if (choosing) {
    return (
      <Chooser
        state={state}
        names={view.names}
        chosen={choice.teams}
        onDone={(teams) => {
          setChoice((current) => ({ ...current, teams }))
          setChoosing(false)
        }}
      />
    )
  }

  const entries = followable(state).filter((entry) => choice.teams.includes(entry.id))
  const mine = new Set(entries.flatMap((entry) => teamsOfEntry(state, entry.id).map((team) => team.id)))
  const time = new Date(file.updatedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  return (
    <>
      <Header>
        <h1>{state.name}</h1>
        <p>
          {stepLabel(state)} · {t('viewer_updated', { time })}
        </p>
      </Header>
      {offline && (
        <p className="viewer-offline" role="status">
          <Icon icon={faWifi} size={16} /> {t('viewer_offline')}
        </p>
      )}
      <main className="viewer">
        <MyTeams state={state} names={view.names} teams={entries} onChoose={() => setChoosing(true)} />
        <Notifications code={code} pushKey={view.pushKey} teams={choice.teams} active={choice.notifications} onActive={setActive} />
        <div className="viewer-tabs" role="group">
          {(['parties', 'ranking'] as const).map((name) => (
            <button key={name} type="button" aria-pressed={tab === name} onClick={() => setTab(name)}>
              {t(`viewer_${name}`)}
            </button>
          ))}
        </div>
        {tab === 'parties' ? (
          <Parties state={state} names={view.names} mine={mine} />
        ) : (
          <Ranking state={state} names={view.names} followed={new Set(entries.map((entry) => entryLabel(state, entry)))} />
        )}
        <footer>
          {t('viewer_privacy')}{' '}
          <a href="https://www.pedtanca.fr/confidentialite/" target="_blank" rel="noreferrer">
            {t('viewer_privacy_link')}
          </a>
        </footer>
      </main>
    </>
  )
}
