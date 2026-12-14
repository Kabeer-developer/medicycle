import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Sidebar } from '../components/Sidebar'
import { authenticatedRequest } from '../api'
import { getApproximateDeviceLocation } from '../utils/location'
import '../styles/MedicinesList.css'
import '../styles/DonationMarketplace.css'
import '../styles/Organization.css'

export function DonationMarketplace() {
  const [params, setParams] = useSearchParams()
  const mine = params.get('mine') === 'true'
  const [listings, setListings] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [origin, setOrigin] = useState(null)
  const [radius, setRadius] = useState('25')
  const [locating, setLocating] = useState(false)
  const [locationError, setLocationError] = useState('')
  const mounted = useRef(false)
  const locationAttempt = useRef(0)
  const query = params.toString()
  const latestQuery = useRef(query)
  useEffect(() => { latestQuery.current = query }, [query])
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; locationAttempt.current += 1 }
  }, [])

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    async function load() {
      setLoading(true)
      setError('')
      try {
        if (!origin && new URLSearchParams(query).get('sortBy') === 'distance') {
          throw new Error('Choose an approximate search area for nearest-first sorting, or browse without location.')
        }
        const result = !mine && origin ? await authenticatedRequest('/donations/nearby', {
          method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...origin, radiusKm: Number(radius), filters: Object.fromEntries(new URLSearchParams(query)),
          }),
        }) : await authenticatedRequest(`/donations?${query}`, { signal: controller.signal })
        if (active) setListings(result)
      } catch (err) {
        if (active && err.name !== 'AbortError') setError(err.message)
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    window.addEventListener('focus', load)
    return () => {
      active = false
      controller.abort()
      window.removeEventListener('focus', load)
    }
  }, [query, refresh, origin, radius, mine])

  function filter(key, value) {
    const next = new URLSearchParams(latestQuery.current)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  async function chooseLocation(source) {
    const attempt = ++locationAttempt.current
    setLocating(true)
    setLocationError('')
    try {
      let approximate
      if (source === 'device') approximate = await getApproximateDeviceLocation()
      else {
        const result = await authenticatedRequest('/location')
        if (!result.location) throw new Error('No saved area is available. Use device location, add an area in Location & Privacy, or browse without location.')
        approximate = { latitude: result.location.latitude, longitude: result.location.longitude }
      }
      if (mounted.current && attempt === locationAttempt.current) {
        if (new URLSearchParams(latestQuery.current).get('mine') === 'true') return
        setOrigin(approximate)
        filter('sortBy', 'distance')
      }
    } catch (err) {
      if (mounted.current && attempt === locationAttempt.current) setLocationError(err.message)
    } finally { if (mounted.current && attempt === locationAttempt.current) setLocating(false) }
  }

  function clearNearby() {
    locationAttempt.current += 1
    setLocating(false)
    setOrigin(null)
    setLocationError('')
    if (params.get('sortBy') === 'distance') filter('sortBy', '')
  }

  function scope(own) {
    locationAttempt.current += 1
    setLocating(false)
    setOrigin(null)
    setLocationError('')
    setParams(own ? { mine: 'true' } : {})
  }

  return (
    <div className="dashboard-layout">
      <Sidebar />
      <main className="medicines-main donation-page workflow-page marketplace-page">
        <header className="medicines-header">
          <div><p className="workflow-eyebrow">YOUR DONATIONS</p><h1>Donation Marketplace</h1><p>List unused sealed medicines and discover available donations.</p></div>
          <div className="donation-actions">
            <Link className="btn-small edit" to="/matches">Match my requirements</Link>
            <Link className="btn-add-medicine" to="/donations/new">Create donation listing</Link>
          </div>
        </header>
        <p className="donation-notice">Browse donations shows published listings with available units that pass current
          safety checks. Inventory items are not visible to others until listed. Listings under review, expired,
          unavailable, or fully reserved are hidden from browse. Listings are not proof of medical suitability or
          legal donation eligibility; professional safety review is still required.</p>
        <div className="donation-toolbar">
          <div className="donation-tabs" aria-label="Listing scope">
            <button type="button" aria-pressed={!mine} onClick={() => scope(false)}>Browse donations</button>
            <button type="button" aria-pressed={mine} onClick={() => scope(true)}>My listings</button>
          </div>
          <button type="button" className="btn-small edit" disabled={loading}
            onClick={() => setRefresh((value) => value + 1)}>Refresh</button>
        </div>
          {!mine && <section className="donation-notice" aria-label="Nearby donation discovery">
            <h2>Find nearby donations</h2>
            <p>Choose an approximate search area. Device coordinates are rounded before being sent; the search does not save them.
              Donors must opt in to nearby discovery. Distances use approximate areas and are rounded to whole kilometres,
              not driving distances. Saved areas may be outdated. Listings without a shared area are omitted from nearby results,
              but remain available in normal browsing. No coordinates are added to the URL.</p>
            <div className="donation-actions">
              <button type="button" disabled={locating} onClick={() => chooseLocation('device')}>
                {locating ? 'Getting search area...' : 'Use device location'}
              </button>
              <button type="button" disabled={locating} onClick={() => chooseLocation('saved')}>Use my saved area</button>
              <Link to="/location">Location &amp; Privacy</Link>
              <button type="button" onClick={clearNearby}>Browse without location</button>
              <label htmlFor="nearby-radius">Search radius
                <select id="nearby-radius" value={radius} disabled={!origin} onChange={(event) => setRadius(event.target.value)}>
                  {[5, 10, 25, 50, 100, 250, 500].map((km) => <option key={km} value={km}>{km} km</option>)}
                </select>
              </label>
            </div>
            {origin && <p role="status">Nearby search is on within {radius} km. The area is kept only for this page session.</p>}
            {!origin && params.get('sortBy') === 'distance' && <p role="status">Choose an area to use nearest-first sorting, or browse without location.</p>}
            {locationError && <p role="alert">{locationError}{origin && ' The previous nearby search area remains in use.'}</p>}
          </section>}
        <div className="medicines-filters">
          <input className="filter-input" aria-label="Search donations" placeholder="Search medicines or descriptions..."
            value={params.get('search') || ''} onChange={(event) => filter('search', event.target.value)} />
          <select className="filter-select" aria-label="Medicine form" value={params.get('form') || ''}
            onChange={(event) => filter('form', event.target.value)}>
            <option value="">All forms</option>
            {['Tablet', 'Capsule', 'Liquid', 'Injection', 'Topical', 'Other'].map((form) =>
              <option value={form} key={form}>{form}</option>)}
          </select>
          {mine && <select className="filter-select" aria-label="Listing status" value={params.get('status') || ''}
            onChange={(event) => filter('status', event.target.value)}>
            <option value="">All statuses</option>
            {['Active', 'Cancelled', 'Expired', 'Unavailable', 'ReviewRequired'].map((status) =>
              <option key={status} value={status}>{status}</option>)}
          </select>}
          <select className="filter-select" aria-label="Expiry window" value={params.get('expiryWithin') || ''}
            onChange={(event) => filter('expiryWithin', event.target.value)}>
            <option value="">All expiry dates</option>
            <option value="7">Expiring within 7 days</option>
            <option value="15">Expiring within 15 days</option>
            <option value="30">Expiring within 30 days</option>
          </select>
          <select className="filter-select" aria-label="Sort donations" value={params.get('sortBy') || (!mine && origin ? 'distance' : 'newest')}
            onChange={(event) => filter('sortBy', event.target.value)}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="expiry">Earliest expiry</option>
            <option value="quantity">Largest quantity</option>
            <option value="name">Name A-Z</option>
            {!mine && <option value="distance" disabled={!origin}>Nearest first (approximate)</option>}
          </select>
        </div>
        {loading ? <p role="status">Loading donation listings...</p> : error ? (
          <div className="error" role="alert">{error}</div>
        ) : listings.length === 0 ? (
          <div className="empty-state"><h2>No matching listings</h2>
            <p>{mine ? 'Create a listing from eligible inventory, or clear your filters.'
              : 'Try clearing filters or browsing without a location. Only published listings with available units and current safety clearance appear here.'}</p>
            <button type="button" className="btn-small edit"
              onClick={() => scope(mine)}>Clear filters</button>
          </div>
        ) : (
          <>
            <p>{listings.length} listing(s)</p>
            <div className="donation-grid">{listings.map((listing) => (
              <article className="donation-card" key={listing._id}>
                {listing.medicine.imageUrl && <img src={listing.medicine.imageUrl} alt={listing.medicine.name} />}
                <div className="donation-card-body">
                  <span className={`donation-status ${listing.status.toLowerCase()}`}>{listing.status}</span>
                  <h2><Link to={`/donations/${listing._id}`}>{listing.medicine.name}</Link></h2>
                  <p>{[listing.medicine.genericName, listing.medicine.strength, listing.medicine.form].filter(Boolean).join(' | ')}</p>
                  <p><strong>{listing.availableQuantity} available of {listing.quantity} listed unit(s)</strong>
                    {listing.reservedQuantity > 0 && ` | ${listing.reservedQuantity} reserved`}
                    {' '}| Expiry: {new Date(listing.medicine.expiryDate).toLocaleDateString(undefined, { timeZone: 'UTC' })}</p>
                  <p>Donor: {listing.donor.displayName}{listing.canManage ? ' (you)' : ''}</p>
                  {listing.organization?.verified && <p>
                    <span className="organization-verified-badge">Verified organization</span>
                    {' '}{listing.organization.name} · {listing.organization.type}
                    {' '}<Link to={`/trust/organizations/${listing.organization._id}`}>Trust profile</Link>
                  </p>}
                  {listing.distanceApproximate && <p>{listing.distanceKm === 0 ? 'Same approximate area' : `About ${listing.distanceKm} km away`}</p>}
                  <p className="donation-description">{listing.description || 'No description provided.'}</p>
                  {listing.reasons.length > 0 && <p>{listing.reasons.join(' ')}</p>}
                  {listing.safety.warnings.map((warning) => <p key={warning.code}>{warning.message}</p>)}
                  <Link className="btn-small edit" to={`/donations/${listing._id}`}>{listing.canManage ? 'Manage listing' : 'View details'}</Link>
                </div>
              </article>
            ))}</div>
          </>
        )}
      </main>
    </div>
  )
}
