import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Sidebar } from '../components/Sidebar'
import { authenticatedRequest } from '../api'
import '../styles/MedicinesList.css'
import '../styles/DonationMarketplace.css'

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
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    let active = true
    const controller = new AbortController()
    async function load() {
      setLoading(true)
      setError('')
      try {
        const data = await authenticatedRequest(`/recalls/notifications?page=${page}&unread=${unread}`, { signal: controller.signal })
        if (active) setResult(data)
      } catch (err) {
        if (active && err.name !== 'AbortError') setError(err.message)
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
    <div className="dashboard-layout"><Sidebar /><main className="medicines-main donation-page">
      <h1>My Recall Alerts</h1><Link to="/recalls">Search recall registry</Link>
      <p className="donation-notice">Alerts are historical notifications, not a current clearance.
        Open the current notice and refresh inventory safety before acting. Reading an alert does not remove a safety block.
        No email or SMS is sent.</p>
      <div className="donation-toolbar">
        <label><input type="checkbox" checked={unread}
          onChange={(event) => { setUnread(event.target.checked); setPage(1) }} /> Unread alerts only</label>
        <button type="button" disabled={loading} onClick={() => setRefresh((value) => value + 1)}>Refresh alerts</button>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      {loading ? <p role="status">Loading recall alerts...</p> : result && <>
        <p>{result.unread} unread | {result.total} matching alert(s)</p>
        {result.notifications.map((alert) => <article className="donation-detail" key={alert._id}>
          <h2>{alert.medicineName} | {alert.readAt ? 'Read' : 'Unread'}</h2>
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
        <div className="donation-actions">
          <button type="button" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>Previous</button>
          <button type="button" disabled={page * result.pageSize >= result.total}
            onClick={() => setPage((value) => value + 1)}>Next</button>
        </div>
      </>}
    </main></div>
  )
}
