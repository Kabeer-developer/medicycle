import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Sidebar } from '../components/Sidebar'
import { authenticatedRequest } from '../api'
import '../styles/MedicinesList.css'
import '../styles/DonationMarketplace.css'

const scopes = [['outgoing', 'Requested by you'], ['incoming', 'On your listings']]

export function Reservations() {
  const [params, setParams] = useSearchParams()
  const scope = scopes.some(([key]) => key === params.get('scope')) ? params.get('scope') : 'outgoing'
  const [result, setResult] = useState(null)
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
        const data = await authenticatedRequest(`/reservations?scope=${scope}&page=${page}`, { signal: controller.signal })
        if (active) setResult(data)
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

  async function cancel(reservation) {
    if (!window.confirm('Cancel this reservation? Its units will become available to other recipients.')) return
    setBusy(reservation._id)
    setError('')
    try {
      await authenticatedRequest(`/reservations/${reservation._id}/cancel`, { method: 'PATCH' })
      window.dispatchEvent(new Event('reservation-updated'))
      setRefresh((value) => value + 1)
    } catch (err) { setError(err.message) } finally { setBusy('') }
  }

  return (
    <div className="dashboard-layout">
      <Sidebar />
      <main className="medicines-main donation-page workflow-page">
        <header className="medicines-header">
          <div><p className="workflow-eyebrow">YOUR DONATIONS</p><h1>Reservations</h1><p>Track reserved units, availability and expiry.</p></div>
          <Link className="btn-small edit" to="/requests">Medicine requests</Link>
        </header>
        <p className="donation-notice">Reservations hold listed units for 48 hours and do not deduct inventory or complete a transfer.
          A reservation is automatically released at expiry or if fresh safety checks fail.
          Verify the current label, expiry and suitability with a pharmacist before any handover.</p>
        <div className="donation-tabs" aria-label="Reservation scope">
          {scopes.map(([key, label]) => <button key={key} type="button" aria-pressed={scope === key}
            onClick={() => changeScope(key)}>{label}</button>)}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {loadError && <div className="error" role="alert">Unable to load reservations: {loadError}
          <button type="button" className="mc-button mc-button--secondary" onClick={() => setRefresh((value) => value + 1)}>Retry</button>
        </div>}
        {loading ? <p role="status">Loading reservations and refreshing expiry/safety status...</p> : !loadError && result && <>
          <p>{result.total} reservation(s)</p>
          {result.reservations.length === 0 ? <div className="empty-state">
            <h2>No {scope === 'outgoing' ? 'reservations made' : 'reservations on your listings'}</h2>
            <p>{scope === 'outgoing' ? 'Reserve units from a donor-approved request.' : 'Approved recipient reservations will appear here.'}</p>
            {scope === 'outgoing' && <Link className="btn-add-medicine" to="/requests?scope=outgoing">View approved requests</Link>}
          </div> : result.reservations.map((reservation) => (
            <article className="donation-detail" key={reservation._id}>
              <header className="medicines-header">
                <h2><Link to={`/donations/${reservation.listingId}`}>{reservation.medicine.name}</Link></h2>
                <span className={`donation-status ${reservation.status.toLowerCase()}`}>{reservation.status}</span>
              </header>
              <p>{[reservation.medicine.genericName, reservation.medicine.strength, reservation.medicine.form].filter(Boolean).join(' | ')}</p>
              <p><strong>{reservation.quantity} reserved unit(s)</strong> | {reservation.availableQuantity} unreserved of {reservation.listingQuantity} listed
                {' '}| Listing expiry: {new Date(reservation.medicine.expiryDate).toLocaleDateString(undefined, { timeZone: 'UTC' })}</p>
              <p>Recipient: {reservation.requester.displayName} | Donor: {reservation.donor.displayName}</p>
              <p>Created {new Date(reservation.createdAt).toLocaleString()}.
                {reservation.status === 'Active' && ` Expires ${new Date(reservation.expiresAt).toLocaleString()}.`}
                {reservation.endedAt && ` Released ${new Date(reservation.endedAt).toLocaleString()}.`}
              </p>
              {reservation.releaseReason && <p>Release reason: {{
                UserCancelled: 'Cancelled by a participant.',
                Expired: 'The 48-hour reservation period ended.',
                SafetyChanged: 'Fresh safety or listing checks no longer pass.',
                TransferCompleted: 'Completed through a confirmed handover.',
              }[reservation.releaseReason]}</p>}
              <p>Current safety status: {reservation.safety.outcome}. {reservation.safety.reasons.join(' ')}</p>
              {reservation.request.details && <p>Request details: {reservation.request.details}</p>}
              <h3>Reservation history</h3>
              <ol className="request-history">{reservation.history.map((item, index) => (
                <li key={`${item.action}-${item.createdAt}-${index}`}>
                  {item.action} ({item.status}) — {new Date(item.createdAt).toLocaleString()}
                </li>
              ))}</ol>
              <div className="donation-actions">
                <Link to={`/requests?scope=${scope === 'incoming' ? 'incoming' : 'outgoing'}`}>View request history</Link>
                {reservation.canInitiateHandover && reservation.status === 'Active' && (
                  <Link to={`/handovers?reservation=${reservation._id}`}>Initiate handover</Link>
                )}
                {reservation.canCancel && <button type="button" className="workflow-danger" disabled={Boolean(busy)}
                  onClick={() => cancel(reservation)}>{busy === reservation._id ? 'Cancelling...' : 'Cancel reservation'}</button>}
              </div>
            </article>
          ))}
          <div className="donation-actions workflow-pagination" aria-label="Reservation pages">
            <button type="button" disabled={page === 1 || Boolean(busy)} onClick={() => setPage((value) => value - 1)}>Previous</button>
            <span>Page {page}</span>
            <button type="button" disabled={page * result.pageSize >= result.total || Boolean(busy)}
              onClick={() => setPage((value) => value + 1)}>Next</button>
            <button type="button" disabled={loading || Boolean(busy)} onClick={() => setRefresh((value) => value + 1)}>Refresh</button>
          </div>
        </>}
      </main>
    </div>
  )
}
