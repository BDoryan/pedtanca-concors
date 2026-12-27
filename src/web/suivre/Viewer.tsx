import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  faArrowUpFromBracket,
  faBell,
  faCheck,
  faChevronLeft,
  faChevronRight,
  faLocationDot,
  faMagnifyingGlass,
  faRotate,
  faTrophy,
  faUserCheck,
  faWifi
} from '@fortawesome/free-solid-svg-icons'
import {
  currentPartyOf,
  entersPlayers,
  isEditable,
  pointsDifference,
  replay,
  teamResults,
  teamsOfEntry,
  type ContestState,
  type Party,
  type Team
} from '@engine/index'
import { followable, showsPlayers, situationOf } from '@shared/following'
import { entryLabel, formatDifference, partyPlace, playersOf, stepLabel, teamLabel, turnLabel } from '@shared/format'
import { t } from '@shared/i18n'
import logo from '@renderer/assets/brand/concors/logo-compact-blanc.svg'
import pedtanca from '@renderer/assets/brand/logo-horizontal-blanc.svg'
import { Icon } from '@renderer/components/ui'
import { defaultGroup, rankingRows } from '@renderer/lib/groups'
import { readContest, subscribe, type PublicView } from './api'
import { MAX_TEAMS, readChoice, saveChoice } from './choice'
import { askSubscription, currentSubscription, notificationSupport, type Support } from './notifications'

const REFRESH = 20_000

type Problem = 'stopped' | 'outdated'
interface Live {
  view: PublicView | null
  problem: Problem | null
  offline: boolean
  /** Heure de la dernière lecture réussie. */
  checkedAt: Date | null
}

/** Relit le concours régulièrement, seulement quand la page est visible. */
function useLiveContest(code: string): Live & { refresh: () => Promise<void> } {
  const [live, setLive] = useState<Live>({ view: null, problem: null, offline: false, checkedAt: null })
  const reload = useRef<() => Promise<void>>(async () => undefined)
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
        if (answer.kind === 'view') return { view: answer.view, problem: null, offline: false, checkedAt: new Date() }
        if (answer.kind === 'same') return { ...current, offline: false, checkedAt: new Date() }
        if (answer.kind === 'offline') return { ...current, offline: true }
        known.current = null
        return { ...current, view: null, problem: answer.kind, offline: false }
      })
    }
    reload.current = refresh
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
  const refresh = useCallback(() => reload.current(), [])
  return { ...live, refresh }
}

/** La page se relit toute seule ; ce bouton le fait tout de suite, et le confirme. */
function RefreshButton({ onRefresh }: { onRefresh: () => Promise<void> }) {
  const [step, setStep] = useState<'idle' | 'busy' | 'done'>('idle')
  useEffect(() => {
    if (step !== 'done') return
    const timer = setTimeout(() => setStep('idle'), 2_000)
    return () => clearTimeout(timer)
  }, [step])
  return (
    <button
      type="button"
      className="viewer-refresh"
      disabled={step === 'busy'}
      onClick={async () => {
        setStep('busy')
        await onRefresh()
        setStep('done')
      }}
    >
      <Icon icon={step === 'done' ? faCheck : faRotate} size={16} /> {t(step === 'done' ? 'viewer_refreshed' : 'viewer_refresh')}
    </button>
  )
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
      <div className="viewer-brand">
        <img src={logo} alt={t('app_name')} />
        <a href="https://www.pedtanca.fr/" target="_blank" rel="noreferrer">
          <span>{t('app_powered_by')}</span>
          <img src={pedtanca} alt="PedTanca" />
        </a>
      </div>
      {children}
    </header>
  )
}

/** « Équipe » ou « joueur » : à la mêlée tournante, on suit une personne. */
const wording = (state: ContestState): 'teams' | 'players' => (entersPlayers(state) ? 'players' : 'teams')

const winsLabel = (count: number): string => t(count > 1 ? 'viewer_wins_many' : 'viewer_wins_one', { count })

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
          const results = teamResults(state, entry.id).filter(({ kind }) => kind !== 'missed')
          const wins = results.filter(({ won }) => won).length
          const justWon = !currentPartyOf(state, entry.id) && state.status !== 'FINISH' && results[0]?.won === true
          return (
            <li key={entry.id} className={`viewer-card${justWon ? ' won' : ''}`}>
              <span className="viewer-team">{entryLabel(state, entry)}</span>
              <strong className="viewer-situation">
                {justWon && <Icon icon={faTrophy} size={22} />} {title}
              </strong>
              {detail && <span>{detail}</span>}
              {results.length > 0 && (
                <div className="viewer-record">
                  <strong>{winsLabel(wins)}</strong>
                  <ul>
                    {[...results].reverse().map((result) => (
                      <li key={result.round} className={result.won ? 'won' : ''}>
                        {result.won && <Icon icon={faTrophy} size={13} />}
                        <span>{t(result.won ? 'result_won' : 'result_lost')}</span>
                        <strong>{t('result_points', { points: result.points, opponent: result.opponentPoints })}</strong>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

interface Notifications {
  support: Support
  busy: boolean
  failed: boolean
  enable: () => Promise<void>
  disable: () => Promise<void>
}

/** onActive : true une fois ce téléphone abonné, false s'il ne l'est plus. */
function useNotifications(code: string, pushKey: string | null, teams: number[], active: boolean, onActive: (active: boolean) => void): Notifications {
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

  const enable = async () => {
    if (!pushKey) return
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

  return { support, busy, failed, enable, disable }
}

/** Première ouverture : à quoi sert la page, en trois lignes. */
function Welcome({ state, onStart, onSkip }: { state: ContestState; onStart: () => void; onSkip: () => void }) {
  const kind = wording(state)
  const waiting = followable(state).length === 0
  const lines = [
    [faUserCheck, waiting ? 'viewer_scrum_wait' : `viewer_welcome_choose_${kind}`],
    [faLocationDot, 'viewer_welcome_see'],
    [faRotate, 'viewer_welcome_live']
  ] as const
  return (
    <main className="viewer-step">
      <h2>{t('viewer_welcome_title')}</h2>
      <ul className="viewer-steps">
        {lines.map(([icon, key]) => (
          <li key={key}>
            <span className="viewer-step-icon" aria-hidden="true">
              <Icon icon={icon} size={20} />
            </span>
            {t(key)}
          </li>
        ))}
      </ul>
      <div className="viewer-actions">
        <button type="button" className="viewer-button" onClick={waiting ? onSkip : onStart}>
          {t(waiting ? 'viewer_welcome_open' : `viewer_choose_${kind}`)}
        </button>
        {!waiting && (
          <button type="button" className="viewer-button light" onClick={onSkip}>
            {t('viewer_welcome_skip')}
          </button>
        )}
      </div>
    </main>
  )
}

/** Juste après le choix de l'équipe. Le navigateur ne montre sa propre question qu'après un toucher sur « Oui ». */
function AskNotifications({ notifications, onYes, onLater }: { notifications: Notifications; onYes: () => void; onLater: () => void }) {
  const { busy, failed } = notifications
  return (
    <main className="viewer-step">
      <span className="viewer-step-icon large" aria-hidden="true">
        <Icon icon={faBell} size={28} />
      </span>
      <h2>{t('viewer_ask_title')}</h2>
      <p>{t('viewer_ask_text')}</p>
      <p className="viewer-error" role="alert">
        {failed && t('viewer_notify_failed')}
      </p>
      <div className="viewer-actions">
        <button type="button" className="viewer-button" disabled={busy} onClick={onYes}>
          {t(busy ? 'viewer_notify_waiting' : 'viewer_ask_yes')}
        </button>
        <button type="button" className="viewer-button light" disabled={busy} onClick={onLater}>
          {t('viewer_ask_later')}
        </button>
      </div>
    </main>
  )
}

/** Sur iPhone, après « Oui » seulement. Ouverte depuis l'écran d'accueil, la page repose la question et l'iPhone demande l'accord. */
function IphoneSteps({ onDone }: { onDone: () => void }) {
  return (
    <main className="viewer-step">
      <h2>{t('viewer_iphone_title')}</h2>
      <p>{t('viewer_iphone_text')}</p>
      <ol className="viewer-numbers">
        <li>
          <span>
            {t('viewer_iphone_share')} <Icon icon={faArrowUpFromBracket} size={18} />
          </span>
        </li>
        <li>
          <span>{t('viewer_iphone_add')}</span>
        </li>
        <li>
          <span>{t('viewer_iphone_open')}</span>
        </li>
      </ol>
      <div className="viewer-actions">
        <button type="button" className="viewer-button" onClick={onDone}>
          {t('viewer_iphone_done')}
        </button>
      </div>
    </main>
  )
}

function NotificationsCard({ notifications, active, onYes }: { notifications: Notifications; active: boolean; onYes: () => void }) {
  const { support, busy, failed, disable } = notifications
  return (
    <section className="viewer-card">
      <h2>
        <Icon icon={active ? faCheck : faBell} size={18} /> {t(active ? 'viewer_notify_active' : 'viewer_notify_title')}
      </h2>
      <p>{t(support === 'denied' ? 'viewer_notify_denied' : active ? 'viewer_notify_active_text' : 'viewer_notify_text')}</p>
      {(support === 'ready' || support === 'iphone') && (
        <button type="button" className={`viewer-button${active ? ' light' : ''}`} disabled={busy} onClick={() => (active ? void disable() : onYes())}>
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
    <div className={`viewer-side${party.winner === null ? '' : party.winner === team ? ' winner' : ' loser'}`}>
      <span>
        <span className="viewer-side-name">
          {party.winner === team && <Icon icon={faTrophy} size={17} />}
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
        <span>{[place, party.winner !== null ? t('viewer_party_done') : party.terrain !== null || state.terrains === 0 ? t('viewer_party_playing') : ''].filter(Boolean).join(' · ')}</span>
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
        <li key={row.key} className={followed.has(row.name) ? 'mine' : ''}>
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
            <strong>{winsLabel(row.stats.wins)}</strong>
            <span>{formatDifference(pointsDifference(row.stats))}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}

/** Page de suivi d'un concours, pour les joueurs : lecture seule, sans compte. */
export function Viewer({ code }: { code: string }) {
  const { view, problem, offline, checkedAt, refresh } = useLiveContest(code)
  const [choice, setChoice] = useState(() => readChoice(code))
  const [choosing, setChoosing] = useState(false)
  /** Marche à suivre sur iPhone. */
  const [guide, setGuide] = useState(false)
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
  }, [choosing, guide, choice.welcomed, choice.asked])
  // Une réponse a été donnée : la question ne revient pas.
  const setActive = useCallback((notifications: boolean) => setChoice((current) => ({ ...current, notifications, asked: true })), [])
  const pushKey = view?.pushKey ?? null
  const notifications = useNotifications(code, pushKey, choice.teams, choice.notifications && view !== null, setActive)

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
          setChoice((current) => ({ ...current, teams, welcomed: true }))
          setChoosing(false)
        }}
      />
    )
  }

  const entries = followable(state).filter((entry) => choice.teams.includes(entry.id))
  const mine = new Set(entries.flatMap((entry) => teamsOfEntry(state, entry.id).map((team) => team.id)))
  const time = (checkedAt ?? new Date(file.updatedAt)).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  const header = (
    <Header>
      <h1>{state.name}</h1>
      <div className="viewer-status">
        <p>
          <strong>{stepLabel(state)}</strong>
          <span>{t('viewer_updated', { time })}</span>
        </p>
        {!offline && <RefreshButton onRefresh={refresh} />}
      </div>
    </Header>
  )
  if (!choice.welcomed) {
    return (
      <>
        {header}
        <Welcome state={state} onStart={() => setChoosing(true)} onSkip={() => setChoice((current) => ({ ...current, welcomed: true }))} />
      </>
    )
  }
  const canNotify = pushKey !== null && entries.length > 0 && notifications.support !== 'none'
  const answered = () => setChoice((current) => ({ ...current, asked: true }))
  const accept = () => (notifications.support === 'iphone' ? setGuide(true) : void notifications.enable())
  if (guide) {
    return (
      <>
        {header}
        <IphoneSteps
          onDone={() => {
            setGuide(false)
            answered()
          }}
        />
      </>
    )
  }
  if (canNotify && notifications.support !== 'denied' && !choice.asked && !choice.notifications && state.status !== 'FINISH') {
    return (
      <>
        {header}
        <AskNotifications notifications={notifications} onYes={accept} onLater={answered} />
      </>
    )
  }
  return (
    <>
      {header}
      {offline && (
        <p className="viewer-offline" role="status">
          <Icon icon={faWifi} size={16} /> {t('viewer_offline')}
        </p>
      )}
      <main className="viewer">
        <MyTeams state={state} names={view.names} teams={entries} onChoose={() => setChoosing(true)} />
        {canNotify && <NotificationsCard notifications={notifications} active={choice.notifications} onYes={accept} />}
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
