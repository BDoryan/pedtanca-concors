import { useMemo, useState, type Ref } from 'react'
import { faClockRotateLeft } from '@fortawesome/free-solid-svg-icons'
import { type ContestState } from '@engine/index'
import { t } from '@shared/i18n'
import { useContests } from '../lib/contests'
import { knownPlayers, suggestPlayers } from '@shared/knownPlayers'
import { Icon } from './ui'

interface PlayerFieldProps {
  id: string
  label: string
  state: ContestState
  value: string
  /** Noms des autres champs du formulaire : ils ne sont pas proposés deux fois. */
  others: string[]
  onChange: (value: string) => void
  inputRef?: Ref<HTMLInputElement>
}

/**
 * Nom d'un joueur. En tapant, les joueurs des anciens concours sont proposés sous le champ :
 * un clic, ou les flèches puis Entrée, remplit le nom. Entrée sans choix valide l'inscription, comme avant.
 */
export function PlayerField({ id, label, state, value, others, onChange, inputRef }: PlayerFieldProps) {
  const { contests } = useContests()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const known = useMemo(() => knownPlayers(contests, state.id), [contests, state.id])
  const taken = useMemo(() => [...state.teams, ...state.entrants].flatMap((entry) => entry.players), [state])
  const names = open ? suggestPlayers(known, value, [...taken, ...others]) : []
  const listId = `${id}-suggestions`

  const close = () => {
    setOpen(false)
    setActive(-1)
  }
  const pick = (name: string) => {
    onChange(name)
    close()
  }

  return (
    <div className="field player-field">
      <label className="form-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        ref={inputRef}
        className="form-control lg"
        maxLength={100}
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={names.length > 0}
        aria-controls={listId}
        aria-activedescendant={active >= 0 && active < names.length ? `${listId}-${active}` : undefined}
        value={value}
        onChange={(event) => {
          onChange(event.target.value)
          setOpen(true)
          setActive(-1)
        }}
        onBlur={close}
        onKeyDown={(event) => {
          if (names.length === 0) return
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            const step = event.key === 'ArrowDown' ? 1 : -1
            setActive((current) => (current < 0 && step < 0 ? names.length - 1 : (current + step + names.length) % names.length))
          } else if (event.key === 'Enter' && active >= 0) {
            event.preventDefault()
            pick(names[active] ?? value)
          } else if (event.key === 'Escape') {
            // Ferme la liste seulement, pas la fenêtre qui contient le champ.
            event.stopPropagation()
            close()
          }
        }}
      />
      {names.length > 0 && (
        <ul className="player-suggestions" id={listId} role="listbox" aria-label={t('known_players')}>
          {names.map((name, index) => (
            <li
              key={name}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              // Le champ garde le curseur : le clic ne ferme pas la liste avant d'être pris en compte.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(name)}
            >
              <Icon icon={faClockRotateLeft} />
              {name}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
