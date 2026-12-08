import '@fontsource-variable/inter'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { takeKeyFromLocation } from './sync/link'
import { App } from './ui/App'
import './ui/styles.css'

// Local data is the only copy: ask the browser not to evict it.
void navigator.storage?.persist?.()

const linkKey = takeKeyFromLocation()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App linkKey={linkKey} />
  </StrictMode>,
)
