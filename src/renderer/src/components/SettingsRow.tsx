import type { ReactNode } from 'react'

interface SettingsRowProps {
  title: ReactNode
  text?: ReactNode
  /** Annonce les changements du texte (état d'une recherche, d'un enregistrement). */
  live?: boolean
  /** Icône ou initiale, devant l'intitulé. */
  mark?: ReactNode
  /** Bouton ou interrupteur, à droite. */
  children?: ReactNode
}

/** Une ligne des Paramètres : ce que c'est à gauche, ce qu'on peut faire à droite. */
export function SettingsRow({ title, text, live = false, mark, children }: SettingsRowProps) {
  return (
    <div className="settings-row">
      {mark}
      <div className="settings-row-copy">
        <strong>{title}</strong>
        {text && <span role={live ? 'status' : undefined}>{text}</span>}
      </div>
      {children && <div className="settings-row-action">{children}</div>}
    </div>
  )
}
