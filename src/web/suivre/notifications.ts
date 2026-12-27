/** Ce que ce téléphone permet : sur iPhone, il faut d'abord ajouter la page à l'écran d'accueil. */
export type Support = 'ready' | 'iphone' | 'denied' | 'none'

const isApple = (): boolean => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

export function notificationSupport(): Support {
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) {
    return Notification.permission === 'denied' ? 'denied' : 'ready'
  }
  return isApple() && !matchMedia('(display-mode: standalone)').matches ? 'iphone' : 'none'
}

const SCOPE = './'

function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const text = atob(key.replaceAll('-', '+').replaceAll('_', '/'))
  return Uint8Array.from(text, (letter) => letter.charCodeAt(0))
}

/** Abonnement déjà pris sur ce téléphone, s'il y en a un. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator)) return null
  const registration = await navigator.serviceWorker.getRegistration(SCOPE)
  return (await registration?.pushManager.getSubscription()) ?? null
}

async function activeWorker(): Promise<ServiceWorkerRegistration> {
  const registration = await navigator.serviceWorker.register('./sw.js', { scope: SCOPE })
  const worker = registration.active ? null : (registration.installing ?? registration.waiting)
  if (worker) {
    await new Promise<void>((resolve, reject) => {
      const check = () => {
        if (worker.state === 'activated') resolve()
        if (worker.state === 'redundant') reject(new Error('service worker'))
      }
      worker.addEventListener('statechange', check)
      check()
    })
  }
  return registration
}

/** Demande l'accord de la personne, puis abonne ce téléphone. null : refusé. */
export async function askSubscription(key: string): Promise<PushSubscription | null> {
  // En premier, dès le toucher : les navigateurs refusent la question sinon.
  if ((await Notification.requestPermission()) !== 'granted') return null
  const { pushManager } = await activeWorker()
  const options = { userVisibleOnly: true, applicationServerKey: keyBytes(key) }
  try {
    return await pushManager.subscribe(options)
  } catch {
    // Abonnement pris avec une ancienne clé : on le remplace.
    await (await pushManager.getSubscription())?.unsubscribe()
    return pushManager.subscribe(options)
  }
}
