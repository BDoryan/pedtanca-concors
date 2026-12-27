import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { config } from '@fortawesome/fontawesome-svg-core'
import '@fortawesome/fontawesome-svg-core/styles.css'
import '@renderer/styles/fonts.css'
import './viewer.css'
import { Viewer } from './Viewer'

config.autoAddCss = false

// Les joueurs n'ont rien à installer : le navigateur ne doit pas le leur proposer.
window.addEventListener('beforeinstallprompt', (event) => event.preventDefault())

const code = new URLSearchParams(location.search).get('c')?.trim().toUpperCase() ?? ''
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Viewer code={code} />
  </StrictMode>
)
