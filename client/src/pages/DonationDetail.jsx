import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Sidebar } from '../components/Sidebar'
import { SafetyAssessment } from '../components/SafetyAssessment'
import { authenticatedRequest } from '../api'
import '../styles/MedicinesList.css'
import '../styles/DonationMarketplace.css'
import '../styles/Organization.css'

export function DonationDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [listing, setListing] = useState(null)
  const [loading, setLoading] = useState(true)
  const [cancelling, setCancelling] = useState(false)
  const [actionError, setActionError] = useState('')
  const [requestQuantity, setRequestQuantity] = useState('1')
  const [requestDetails, setRequestDetails] = useState('')
  const [requesting, setRequesting] = useState(false)
  const [requestError, setRequestError] = useState('')
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    async function load() {
      setLoading(true)
      setError('')
      try {
        const result = await authenticatedRequest(`/donations/${id}`, { signal: controller.signal })
        if (active) setListing(result)
      } catch (err) {
        if (active && err.name !== 'AbortError') setError(err.message)
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => { active = false; controller.abort() }
  }, [id, refresh])

  async function cancelListing() {
    if (!window.confirm('Cancel this donation listing? It will be removed from available donations. Inventory quantity will not change.')) return
    setCancelling(true)
    setActionError('')
    try {
      setListing(await authenticatedRequest(`/donations/${id}/cancel`, { method: 'PATCH' }))
    } catch (err) {
      setActionError(err.message)
    } finally {
      setCancelling(false)
    }
  }

  async function submitRequest(event) {
    event.preventDefault()
    setRequesting(true)
    setRequestError('')
    try {
      await authenticatedRequest('/requests', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ listingId: id, quantity: Number(requestQuantity), details: requestDetails }),
      })
      navigate('/requests?scope=outgoing')
    } catch (err) { setRequestError(err.message) } finally { setRequesting(false) }
  }

  return (
    <div className="dashboard-layout">
      <Sidebar />
      <main className="medicines-main donation-page workflow-page listing-detail-page">
        <Link className="listing-back" to={listing?.canManage ? '/donations?mine=true' : '/donations'}>Back to donations</Link>
        {loading ? <p role="status">Loading donation details...</p> : error ? (
          <div className="error" role="alert">{error}<button type="button" onClick={() => setRefresh((value) => value + 1)}>Retry</button></div>
        ) : listing && (
          <article className="donation-detail">
            <header className="medicines-header">
              <div><p className="workflow-eyebrow">DONATION LISTING</p><h1>{listing.medicine.name}</h1></div>
              <span className={`donation-status ${listing.status.toLowerCase()}`}>{listing.status}</span>
            </header>
            {listing.medicine.imageUrl && <img className="donation-detail-image" src={listing.medicine.imageUrl} alt={listing.medicine.name} />}
            <p className="donation-notice">This listing is not a medical recommendation or safety certification.
              No medicine has been reserved, requested, or transferred by viewing or publishing it.</p>
            {listing.status === 'Cancelled' && <p role="status">Cancelled by the donor.</p>}
            <SafetyAssessment safety={listing.safety} />
            <dl className="donation-info">
              {[
                ['Donation quantity', `${listing.quantity} unit(s)`],
                  ['Available to request/reserve', `${listing.availableQuantity} unit(s)`],
                  ['Currently reserved', `${listing.reservedQuantity} unit(s)`],
                ['Generic name', listing.medicine.genericName],
                ['Strength', listing.medicine.strength],
                ['Form', listing.medicine.form],
                ['Manufacturer', listing.medicine.manufacturer],
                ['Batch number', listing.medicine.batchNumber],
                ['Packaging', listing.medicine.packagingCondition],
                ['Unused pack', listing.unusedConfirmed ? 'Confirmed by donor' : 'Not confirmed'],
                ['Expiry date', new Date(listing.medicine.expiryDate).toLocaleDateString(undefined, { timeZone: 'UTC' })],
                ['Donor', listing.donor.displayName],
                ...(listing.organization?.verified
                  ? [['Organization', `${listing.organization.name} (${listing.organization.type}) — verified`]]
                  : []),
                ['Listed on', new Date(listing.createdAt).toLocaleString()],
                ['Updated on', new Date(listing.updatedAt).toLocaleString()],
                ...(listing.cancelledAt ? [['Cancelled on', new Date(listing.cancelledAt).toLocaleString()]] : []),
              ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || 'Not provided'}</dd></div>)}
            </dl>
            <h2>Donation description</h2>
            <p className="donation-description">{listing.description || 'No description provided.'}</p>
            <p>Only the donor name and, when verified, organization name and type are displayed.
              Private account and contact information is not shared.</p>
            <div className="donation-actions">
              {listing.organization?._id && <Link to={`/trust/organizations/${listing.organization._id}`}>
                Organization trust profile
              </Link>}
              {!listing.canManage && <Link to={`/reports/new?type=Listing&id=${listing._id}`}>Report listing</Link>}
              {listing.canManage && listing.status !== 'Cancelled' && <>
                <Link className="btn-small edit" to={`/donations/${id}/edit`}>Edit listing</Link>
                <button className="workflow-danger" type="button" disabled={cancelling} onClick={cancelListing}>
                  {cancelling ? 'Cancelling...' : 'Cancel listing'}
                </button>
              </>}
              {listing.canManage && <Link to={`/medicines/${listing.medicine._id}`}>View inventory medicine</Link>}
              <button className="btn-small edit" type="button" disabled={cancelling} onClick={() => setRefresh((value) => value + 1)}>Refresh status</button>
            </div>
            {actionError && <p className="error" role="alert">{actionError}</p>}
            {!listing.canManage && listing.status === 'Active' && listing.availableQuantity === 0 &&
              <p role="status">All listed units are currently reserved. Check back if a reservation is cancelled or expires.</p>}
            {!listing.canManage && listing.status === 'Active' && listing.availableQuantity > 0 && listing.safety?.eligible && (
              <form className="donation-detail safety-review-form" onSubmit={submitRequest} aria-labelledby="request-this-donation">
                <h2 id="request-this-donation">Request this donation</h2>
                {requestError && <p className="error" role="alert">{requestError}</p>}
                <p>A donor may approve or reject your request. Approval does not reserve or transfer any inventory.
                  Do not enter medical, prescription, diagnosis, or personal information.</p>
                <label htmlFor="request-quantity">Requested recorded units (not doses or packs)
                  <input id="request-quantity" required type="number" min="1" max={listing.availableQuantity} step="1"
                    value={requestQuantity} onChange={(event) => setRequestQuantity(event.target.value)} />
                </label>
                <label htmlFor="request-details">Optional details (max 1000 characters)
                  <textarea id="request-details" maxLength={1000} rows={3} value={requestDetails}
                    onChange={(event) => setRequestDetails(event.target.value)}
                    placeholder="Logistics details only. Do not include sensitive information." />
                </label>
                <button className="btn-add-medicine" type="submit" disabled={requesting || listing.availableQuantity < 1}>
                  {requesting ? 'Submitting request...' : 'Send medicine request'}
                </button>
              </form>
            )}
          </article>
        )}
      </main>
    </div>
  )
}
