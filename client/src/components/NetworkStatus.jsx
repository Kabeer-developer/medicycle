import { useEffect, useState } from 'react'
import './NetworkStatus.css'

export function NetworkStatus() {
  const [online, setOnline] = useState(() => navigator.onLine)
  const [staleData, setStaleData] = useState(false)

  useEffect(() => {
    function handleOnline() {
      setOnline(true)
    }

    function handleOffline() {
      setOnline(false)
      setStaleData(true)
    }

    function handleStaleData() {
      setStaleData(true)
    }

    function handleFreshSession() {
      setStaleData(false)
    }

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    window.addEventListener('medicycle:stale-data', handleStaleData)
    window.addEventListener('medicycle:clear-stale-data', handleFreshSession)

    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener('medicycle:stale-data', handleStaleData)
      window.removeEventListener('medicycle:clear-stale-data', handleFreshSession)
    }
  }, [])

  if (!online) {
    return (
      <div className="network-status network-status-offline" role="status" aria-live="polite">
        Offline. Saved data may be stale; do not use it for safety decisions. Changes need a live connection.
      </div>
    )
  }

  if (staleData) {
    return (
      <div className="network-status network-status-stale" role="status" aria-live="polite">
        Showing saved data that may be out of date.
        <button type="button" onClick={() => window.location.reload()}>
          Refresh data
        </button>
      </div>
    )
  }

  return null
}
