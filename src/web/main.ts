import { moveToNewAddress, receiveFromOldAddress } from './moving'

async function open(): Promise<void> {
  if (receiveFromOldAddress() || (await moveToNewAddress())) return
  // Version web : `window.pm` est fourni ici au lieu du preload d'Electron, avant le rendu.
  await import('./install')
  await import('../renderer/src/main')
}

void open()
