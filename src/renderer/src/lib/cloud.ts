import { useEffect, useState } from 'react'
import type { CloudStatus } from '@shared/api'

/** Compte connecté et état de la copie en ligne, partagés par le menu et les paramètres. */
export function useCloud(): CloudStatus | null {
  const [status, setStatus] = useState<CloudStatus | null>(null)
  useEffect(() => {
    let active = true
    // Un changement arrivé pendant la première lecture est plus récent qu'elle.
    const unsubscribe = window.pm.onCloudChanged((next) => {
      active = false
      setStatus(next)
    })
    void window.pm.getCloudStatus().then((initial) => {
      if (active) setStatus(initial)
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])
  return status
}
