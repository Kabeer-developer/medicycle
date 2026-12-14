import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Sidebar } from '../components/Sidebar'
import { authenticatedRequest } from '../api'
import '../styles/MedicinesList.css'
import '../styles/DonationMarketplace.css'

const scopes = [
  ['outgoing', 'Requests sent'],
  ['incoming', 'Requests received'],
  ['notifications', 'Notifications'],
]

export function Requests() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const scope = scopes.some(([key]) => key === params.get('scope')) ? params.get('scope') : 'outgoing'
  const [data, setData] = useState(null)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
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
        const result = scope === 'notifications'
          ? await authenticatedRequest(`/requests/notifications?page=${page}`, { signal: controller.signal })
          : await authenticatedRequest(`/requests?scope=${scope}&page=${page}`, { signal: controller.signal })
        if (active) setData(result)
      } catch (err) {
        if (active && err.name !== 'AbortError') setLoadError(err.message)
      } finally { if (active) setLoading(false) }
    }
    load()
    return () => { active = false; controller.abort() }
  }, [scope, page, refresh])

  function changeScope(next) {
    setPage(1)
    setParams({ scope: next }, { replace: true })
  }

  async function act(request, action) {
    if (action === 'approve' && !window.confirm(
      'Approve this request? Approval does not reserve inventory or guarantee the medicine will remain available. Reservation is a separate step.'
    )) return
    setBusy(`${request._id}:${action}`)
    setError('')
    try {
      await authenticatedRequest(`/requests/${request._id}/${action}`, { method: 'PATCH' })
      window.dispatchEvent(new Event('request-updated'))
      setRefresh((value) => value + 1)
    } catch (err) { setError(err.message) } finally { setBusy('') }
  }

  async function markRead(notification) {
    setBusy(notification._id)
    setError('')
    try {
      await authenticatedRequest(`/requests/notifications/${notification._id}/read`, { method: 'PATCH' })
      window.dispatchEvent(new Event('request-notification-read'))
      setRefresh((value) => value + 1)
    } catch (err) { setError(err.message) } finally { setBusy('') }
  }

  async function reserve(request) {
    setBusy(`${request._id}:reserve`)
    setError('')
    try {
      await authenticatedRequest('/reservations', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId: request._id }),
      })
      window.dispatchEvent(new Event('reservation-updated'))
      navigate('/reservations?scope=outgoing')
    } catch (err) { setError(err.message) } finally { setBusy('') }
  }

  return (
    <div className="dashboard-layout">
      <Sidebar />
      <main className="medicines-main donation-page workflow-page">
        <header className="medicines-header">
          <div><p className="workflow-eyebrow">YOUR DONATIONS</p><h1>Medicine Requests</h1><p>Track incoming and outgoing requests and their status history.</p></div>
          <Link className="btn-small edit" to="/donations">Find donations</Link>
        </header>
        <p className="donation-notice">A request and donor approval do not reserve, transfer, or guarantee inventory.
          A separate reservation must confirm current availability. Check safety and expiry again before any transfer.
          Do not include diagnoses, prescriptions, or personal/health information in request details.</p>
        <div className="donation-tabs" aria-label="Request views">
          {scopes.map(([key, label]) => <button key={key} type="button" aria-pressed={scope === key}
            onClick={() => changeScope(key)}>{label}{key === 'notifications' && data?.unread ? ` (${data.unread} unread)` : ''}</button>)}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {loadError && <div className="error" role="alert">Unable to load requests: {loadError}
          <button type="button" className="mc-button mc-button--secondary" onClick={() => setRefresh((value) => value + 1)}>Retry</button>
        </div>}
        {loading ? <p role="status">Loading {scope === 'notifications' ? 'notifications' : 'requests'}...</p> : !loadError && data && <>
          {scope === 'notifications' ? (
            <>
              <p>{data.unread} unread | {data.total} notification(s)</p>
              {data.notifications.length === 0 ? <div className="empty-state"><h2>No request notifications yet</h2>
                <p>Updates about your requests will appear here.</p></div> : data.notifications.map((item) => (
                <article className="donation-detail" key={item._id}>
                  <h2>{item.event} | {item.readAt ? 'Read' : 'Unread'}</h2>
                  <p>{item.message}</p>
                  <p>{item.medicine.name} | {item.quantity} unit(s) | Current request status: {item.status}</p>
                  <p>Recorded {new Date(item.createdAt).toLocaleString()}.
                    Notifications are in-app only; no email or SMS is sent.</p>
                  <div className="donation-actions">
                    <Link to={`/donations/${item.listingId}`}>View donation listing</Link>
                    <button type="button" disabled={Boolean(busy) || Boolean(item.readAt)}
                      onClick={() => markRead(item)}>{busy === item._id ? 'Saving...' : 'Mark read'}</button>
                  </div>
                </article>
              ))}
            </>
          ) : (
            <>
              <p>{data.total} request(s)</p>
              {data.requests.length === 0 ? <div className="empty-state">
                <h2>No {scope === 'incoming' ? 'incoming' : 'outgoing'} requests</h2>
                <p>{scope === 'incoming' ? 'New requests for your donation listings will appear here.' : 'Find an eligible listing to send a request.'}</p>
                {scope === 'outgoing' && <Link className="btn-add-medicine" to="/donations">Browse donations</Link>}
              </div> : data.requests.map((request) => (
                <article className="donation-detail" key={request._id}>
                  <header className="medicines-header">
                    <h2><Link to={`/donations/${request.listingId}`}>{request.medicine.name}</Link></h2>
                    <span className={`donation-status ${request.status.toLowerCase()}`}>{request.status}</span>
                  </header>
                  <p>{[request.medicine.genericName, request.medicine.strength, request.medicine.form].filter(Boolean).join(' | ')}</p>
                  <p><strong>{request.quantity} requested unit(s)</strong> | Expiry on listing snapshot: {new Date(request.medicine.expiryDate).toLocaleDateString(undefined, { timeZone: 'UTC' })}</p>
                  <p>{request.requester.displayName}{request.requester.isYou ? ' (you)' : ''} → {request.donor.displayName}{request.donor.isYou ? ' (you)' : ''}</p>
                  {request.details && <><h3>Request details</h3><p className="donation-description">{request.details}</p></>}
                  <h3>Status history</h3>
                  <ol className="request-history">{request.history.map((item, index) => (
                    <li key={`${item.action}-${item.createdAt}-${index}`}>
                      {item.action} by {item.actor} — {new Date(item.createdAt).toLocaleString()}
                    </li>
                  ))}</ol>
                  {request.status === 'Approved' && request.reservation?.status === 'Active' && <p className="donation-notice">
                    Reserved until {new Date(request.reservation.expiresAt).toLocaleString()}. Inventory quantity has not changed.
                  </p>}
                  {request.status === 'Approved' && request.reservation?.status !== 'Active' && <p className="donation-notice">
                    Approved, not reserved. Verify fresh availability before reserving.
                    {request.reservation && ` Previous reservation status: ${request.reservation.status}.`}
                  </p>}
                  <div className="donation-actions">
                    {request.canApprove && <button type="button" disabled={Boolean(busy)}
                      onClick={() => act(request, 'approve')}>{busy === `${request._id}:approve` ? 'Approving...' : 'Approve (does not reserve)'}</button>}
                    {request.canReject && <button type="button" className="workflow-danger" disabled={Boolean(busy)}
                      onClick={() => act(request, 'reject')}>{busy === `${request._id}:reject` ? 'Declining...' : 'Reject request'}</button>}
                    {request.canCancel && <button type="button" className="workflow-danger" disabled={Boolean(busy)}
                      onClick={() => act(request, 'cancel')}>{busy === `${request._id}:cancel` ? 'Cancelling...' : 'Cancel request'}</button>}
                    {request.canReserve && <button type="button" disabled={Boolean(busy)}
                      onClick={() => reserve(request)}>{busy === `${request._id}:reserve` ? 'Reserving...' : 'Reserve available units'}</button>}
                  </div>
                </article>
              ))}
            </>
          )}
          <div className="donation-actions workflow-pagination" aria-label="Request pages">
            <button type="button" disabled={page === 1 || Boolean(busy)} onClick={() => setPage((value) => value - 1)}>Previous</button>
            <span>Page {page}</span>
            <button type="button" disabled={page * data.pageSize >= data.total || Boolean(busy)}
              onClick={() => setPage((value) => value + 1)}>Next</button>
            <button type="button" disabled={loading || Boolean(busy)} onClick={() => setRefresh((value) => value + 1)}>Refresh</button>
          </div>
        </>}
      </main>
    </div>
  )
}
