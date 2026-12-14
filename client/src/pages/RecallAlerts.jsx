import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Sidebar } from '../components/Sidebar'
import { authenticatedRequest } from '../api'
import '../styles/MedicinesList.css'
import '../styles/DonationMarketplace.css'
import '../styles/Recall.css'

const messages = {
  Affected: 'Your recorded medicine and batch matched this active recall. Do not donate; follow the source notice.',
  Potential: 'Missing label information could match this recall. Donation is on hold until the details are verified.',
  Updated: 'A recall previously affecting this inventory was updated. Open the current notice and recheck the label.',
  Resolved: 'This recall notice was resolved. Other safety checks still apply; resolution does not certify medical suitability.',
}

export function RecallAlerts() {
  const [result, setResult] = useState(null)
  const [page, setPage] = useState(1)
  const [unread, setUnread] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState('')
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    let active = true
    const controller = new AbortController()
    async function load() {
      setLoading(true)
      setError('')
      setLoadError('')
      try {
        const data = await authenticatedRequest(`/recalls/notifications?page=${page}&unread=${unread}`, { signal: controller.signal })
        if (active) setResult(data)
      } catch (err) {
        if (active && err.name !== 'AbortError') setLoadError(err.message)
      } finally { if (active) setLoading(false) }
    }
    load()
    return () => { active = false; controller.abort() }
  }, [page, unread, refresh])

  async function markRead(id) {
    setSaving(id)
    setError('')
    try {
      await authenticatedRequest(`/recalls/notifications/${id}/read`, { method: 'PATCH' })
      window.dispatchEvent(new Event('recall-alert-read'))
      setRefresh((value) => value + 1)
    } catch (err) { setError(err.message) } finally { setSaving('') }
  }
  return (
    <div className="dashboard-layout"><Sidebar /><main className="medicines-main donation-page workflow-page recall-page">
      <header className="medicines-header"><div><p className="workflow-eyebrow">SAFETY &amp; RECALLS</p>
        <h1>My Recall Alerts</h1><p>Review recall updates for your inventory.</p></div>
        <Link className="btn-small edit" to="/recalls">Search recall registry</Link>
      </header>
      <p className="donation-notice">Alerts are historical notifications, not a current clearance.
        Open the current notice and refresh inventory safety before acting. Reading an alert does not remove a safety block.
        No email or SMS is sent.</p>
      <div className="donation-toolbar">
        <label><input type="checkbox" checked={unread}
          onChange={(event) => { setUnread(event.target.checked); setPage(1) }} /> Unread alerts only</label>
        <button className="recall-control" type="button" disabled={loading || Boolean(saving)} onClick={() => setRefresh((value) => value + 1)}>Refresh alerts</button>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      {loadError && <p role="alert" className="error">Unable to load current recall alerts: {loadError}. Refresh to try again.</p>}
      {loading ? <p role="status">Loading recall alerts...</p> : !loadError && result && <>
        <p>{result.unread} unread | {result.total} matching alert(s)</p>
        {!result.notifications.length && <div className="empty-state recall-empty">
          <h2>{result.total ? 'No alerts on this page' : unread ? 'No unread alerts' : 'No recall alerts'}</h2>
          <p>No alerts does not mean your medicines are safe or cleared.</p>
          {unread && <button className="recall-control" type="button" onClick={() => { setUnread(false); setPage(1) }}>Show all alerts</button>}
        </div>}
        {result.notifications.map((alert) => <article className={`donation-detail recall-alert recall-match-${alert.match?.toLowerCase()}`} key={alert._id}>
          <div className="recall-card-heading"><h2>{alert.medicineName}</h2>
            <span className={`recall-read${alert.readAt ? '' : ' unread'}`}>{alert.readAt ? 'Read' : 'Unread'}</span></div>
          <p>Batch: {alert.batchNumber || 'Missing'} | {alert.severity} | Notice {alert.reference}</p>
          <p>{messages[alert.match]}</p>
          <p>Recorded {new Date(alert.createdAt).toLocaleString()} from notice revision {alert.revision + 1}.</p>
          <div className="donation-actions">
            <Link to={`/recalls/${alert.recallId}`}>Current recall notice</Link>
            <Link to={`/medicines/${alert.medicineId}`}>Inventory medicine (if still present)</Link>
            {!alert.readAt && <button type="button" disabled={Boolean(saving)} onClick={() => markRead(alert._id)}>
              {saving === alert._id ? 'Saving...' : 'Mark read'}
            </button>}
          </div>
        </article>)}
        <div className="donation-actions workflow-pagination" aria-label="Recall alert pages">
          <button type="button" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>Previous</button>
          <span>Page {page}</span>
          <button type="button" disabled={page * result.pageSize >= result.total}
            onClick={() => setPage((value) => value + 1)}>Next</button>
        </div>
      </>}
    </main></div>
  )
}
