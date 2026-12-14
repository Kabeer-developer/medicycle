import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import MainApp from './MainApp.jsx'
import { NetworkStatus } from './components/NetworkStatus.jsx'
import { SkipToContent } from './components/SkipToContent.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <>
      <SkipToContent />
      <NetworkStatus />
      <MainApp />
    </>
  </StrictMode>,
)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/service-worker.js').catch((error) => {
    console.error('MediCycle offline app-shell registration failed.', error)
  })
}
