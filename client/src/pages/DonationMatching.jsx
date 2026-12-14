import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Sidebar } from '../components/Sidebar'
import { authenticatedRequest } from '../api'
import { getApproximateDeviceLocation } from '../utils/location'
import '../styles/MedicinesList.css'
import '../styles/DonationMarketplace.css'

export function DonationMatching() {
  const [draft, setDraft] = useState({
    medicineName: '', matchBy: 'Brand', strength: '', form: '', quantity: '',
    minimumDaysRemaining: '1', preferNearExpiry: false,
  })
  const [query, setQuery] = useState('')
  const [useAI, setUseAI] = useState(false)
  const [interpretation, setInterpretation] = useState(null)
  const [origin, setOrigin] = useState(null)
  const [radius, setRadius] = useState('25')
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const mounted = useRef(false)
  const controller = useRef(null)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; controller.current?.abort() }
  }, [])

  function edit(field, value) {
    setDraft((current) => ({ ...current, [field]: value }))
    setResult(null)
    setError('')
  }

  async function perform(kind, work) {
    controller.current?.abort()
    const request = new AbortController()
    controller.current = request
    setBusy(kind)
    setError('')
    setResult(null)
    try { await work(request.signal) }
    catch (err) {
      if (mounted.current && !request.signal.aborted) setError(err.message)
    } finally {
      if (mounted.current && !request.signal.aborted) setBusy('')
    }
  }

  function extract() {
    setInterpretation(null)
    perform('interpret', async (signal) => {
      const data = await authenticatedRequest('/matches/interpret', {
        method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, useAI }),
      })
      if (!mounted.current || signal.aborted) return
      setInterpretation(data)
      setDraft((current) => ({
        ...current, ...data.criteria, quantity: data.criteria.quantity === null ? '' : String(data.criteria.quantity),
      }))
    })
  }

  function search(event) {
    event.preventDefault()
    perform('search', async (signal) => {
      const data = await authenticatedRequest('/matches/search', {
        method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...draft, quantity: Number(draft.quantity), minimumDaysRemaining: Number(draft.minimumDaysRemaining),
          nearby: origin ? { ...origin, radiusKm: Number(radius) } : null,
        }),
      })
      if (mounted.current && !signal.aborted) setResult(data)
    })
  }

  function chooseLocation(source) {
    perform('location', async (signal) => {
      let approximate
      if (source === 'device') approximate = await getApproximateDeviceLocation()
      else {
        const data = await authenticatedRequest('/location', { signal })
        if (!data.location) throw new Error('No saved area exists. Add one in Location & Privacy, use device location, or search without distance.')
        approximate = { latitude: data.location.latitude, longitude: data.location.longitude }
      }
      if (mounted.current && !signal.aborted) setOrigin(approximate)
    })
  }

  return (
    <div className="dashboard-layout">
      <Sidebar />
      <main className="medicines-main donation-page workflow-page matching-page">
        <header className="medicines-header">
          <div><p className="workflow-eyebrow">YOUR DONATIONS</p><h1>Donation Matching</h1><p>Explainable recommendations for your explicit recipient requirements.</p></div>
          <Link className="btn-small edit" to="/donations">Browse marketplace</Link>
        </header>
        <p className="donation-notice">Matching is logistical, not medical advice. Enter label information verified with a pharmacist.
          Matching generic text does not establish medical equivalence or recommend substitution.
          Only currently eligible listings from other donors are considered. No inventory is reserved or changed.</p>

        <fieldset className="matching-controls" disabled={Boolean(busy)}>
          <section className="donation-detail" aria-labelledby="matching-query">
            <h2 id="matching-query">Optional search sentence</h2>
            <label htmlFor="match-query">Describe exact label requirements and recorded units</label>
            <textarea id="match-query" maxLength={500} rows={2} value={query}
              placeholder="Find 5 tablets of [exact medicine name] 10 mg"
              onChange={(event) => { setQuery(event.target.value); setInterpretation(null) }} />
            <p>This helper recognizes explicit names and strengths from eligible listings, supported forms, and unit counts.
              It cannot choose a treatment, interpret dosing, or suggest alternatives. Unrecognized or ambiguous fields must be entered manually.</p>
            <label className="donation-confirm">
              <input type="checkbox" checked={useAI} onChange={(event) => setUseAI(event.target.checked)} />
              Use optional Gemini filter extraction. Only anonymous evidence references and allowlisted grammar words are sent;
              never your raw sentence, medicine names, strength values, unit counts, account details, or location.
            </label>
            <button type="button" className="btn-small edit" disabled={!query.trim()} onClick={extract}>
              {busy === 'interpret' ? 'Extracting...' : 'Extract filters for review'}
            </button>
            {interpretation && <div className="donation-notice" role="status">
              <strong>{interpretation.source === 'gemini' ? 'Gemini-assisted extraction' : 'Rule-based extraction'}</strong>
              <p>{interpretation.notice}</p>
              {interpretation.ambiguousFields.length > 0 && <p>Multiple values mentioned: {interpretation.ambiguousFields.join(', ')}. Confirm your intended value yourself.</p>}
              {interpretation.missingFields.length > 0 && <p>Not determined: {interpretation.missingFields.join(', ')}.</p>}
              <p>Filters only: confirm or correct the requirements below, then select Find matches to run or refresh results.</p>
            </div>}
          </section>

          <section className="donation-detail" aria-labelledby="matching-area">
            <h2 id="matching-area">Optional approximate distance</h2>
            <p>Device coordinates are rounded before sending and kept only for this page session.
              Nearby matching includes only donors who explicitly share an approximate area. Other eligible donors remain available without distance.
              No search coordinates go into URLs, storage, Gemini, or results.</p>
            <div className="donation-actions">
              <button type="button" onClick={() => chooseLocation('device')}>Use device location</button>
              <button type="button" onClick={() => chooseLocation('saved')}>Use my saved area</button>
              <button type="button" onClick={() => { setOrigin(null); setResult(null); setError('') }}>Match without distance</button>
              <Link to="/location">Location &amp; Privacy</Link>
              <label htmlFor="match-radius">Radius
                <select id="match-radius" value={radius} disabled={!origin}
                  onChange={(event) => { setRadius(event.target.value); setResult(null) }}>
                  {[5, 10, 25, 50, 100, 250, 500].map((km) => <option key={km} value={km}>{km} km</option>)}
                </select>
              </label>
            </div>
            <p role="status">{origin ? `Approximate distance enabled within ${radius} km. Saved areas may be outdated.` : 'No location selected. Distance will not affect ranking.'}</p>
          </section>

          <form onSubmit={search} className="donation-detail safety-review-form" aria-labelledby="matching-requirements">
            <h2 id="matching-requirements">Your requirements</h2>
            <label htmlFor="match-by">Label field
              <select id="match-by" value={draft.matchBy} onChange={(event) => edit('matchBy', event.target.value)}>
                <option value="Brand">Exact brand label</option><option value="Generic">Exact generic label</option>
              </select>
            </label>
            <label htmlFor="match-name">Exact medicine name
              <input id="match-name" required maxLength={200} value={draft.medicineName}
                onChange={(event) => edit('medicineName', event.target.value)} />
            </label>
            <label htmlFor="match-strength">Exact strength from label
              <input id="match-strength" required maxLength={200} placeholder="e.g. 650 mg" value={draft.strength}
                onChange={(event) => edit('strength', event.target.value)} />
            </label>
            <label htmlFor="match-form">Dosage form
              <select id="match-form" required value={draft.form} onChange={(event) => edit('form', event.target.value)}>
                <option value="">Choose a form</option>
                {['Tablet', 'Capsule', 'Liquid', 'Injection', 'Topical'].map((form) => <option key={form}>{form}</option>)}
              </select>
            </label>
            <label htmlFor="match-quantity">Requested recorded units (not doses or packs)
              <input id="match-quantity" required type="number" min="1" step="1" value={draft.quantity}
                onChange={(event) => edit('quantity', event.target.value)} />
            </label>
            <label htmlFor="match-days">Minimum remaining shelf life (UTC days)
              <input id="match-days" required type="number" min="1" max="3650" step="1" value={draft.minimumDaysRemaining}
                onChange={(event) => edit('minimumDaysRemaining', event.target.value)} />
            </label>
            <label className="donation-confirm">
              <input type="checkbox" checked={draft.preferNearExpiry}
                onChange={(event) => edit('preferNearExpiry', event.target.checked)} />
              Prioritize earlier-expiring eligible stock above my minimum shelf life.
              This is a logistics preference, never advice to increase or accelerate medicine use.
            </label>
            <p>Each listing must independently cover your quantity. Strengths are compared as label text, without unit conversions.
              Organization verification and donor reputation are unavailable and earn no ranking boost.</p>
            <button type="submit" className="btn-add-medicine">{interpretation ? 'Confirm requirements & find matches' : 'Find matches'}</button>
          </form>
        </fieldset>

        {busy && <p role="status">{busy === 'search' ? 'Checking current eligibility and ranking matches...' :
          busy === 'location' ? 'Getting approximate search area...' : 'Extracting explicit requirements for confirmation...'}</p>}
        {error && <div className="error" role="alert">{error}{origin && ' Your previously selected approximate area remains enabled.'}</div>}
        {result && <section aria-labelledby="matching-results">
          <h2 id="matching-results">{result.matches.length} matching donation(s)</h2>
          <p className="donation-notice">{result.notice}</p>
          <p>{result.ranking}</p>
          <p>Rule-based ranking generated {new Date(result.generatedAt).toLocaleString()}. These are snapshots; repeat your search after changes.
            Scores are logistics points, not clinical confidence or donor trust ratings.</p>
          {!result.matches.length ? <div className="empty-state">
            <h3>No eligible matches meet all requirements</h3>
            <p>Verify the exact label spelling, strength and form, or check back later.
              Your quantity, shelf-life and optional radius are strict requirements. No substitutes are suggested.</p>
          </div> : <div className="matching-results">{result.matches.map((match) => {
            const { listing } = match
            return <article className="donation-detail" key={listing._id}>
              <h3>#{match.rank} <Link to={`/donations/${listing._id}`}>{listing.medicine.name}</Link></h3>
              <p>{listing.medicine.genericName} | {listing.medicine.strength} | {listing.medicine.form}</p>
              <p><strong>{match.score} / {match.maximumScore} logistics points</strong></p>
              <p>{listing.availableQuantity} available unit(s) of {listing.quantity} listed |
                {' '}{match.daysUntilExpiry} day(s) remaining |
                {' '}Expiry: {new Date(listing.medicine.expiryDate).toLocaleDateString(undefined, { timeZone: 'UTC' })}</p>
              <p>Donor: {listing.donor.displayName}{listing.distanceApproximate && ` | About ${listing.distanceKm} km between approximate areas`}</p>
              {match.daysUntilExpiry <= 30 && <p className="donation-notice">Near expiry. Recheck the label and practical transfer time with a pharmacist. Do not accelerate use to avoid waste.</p>}
              <h4>Why this match?</h4>
              <ul className="matching-factors">{match.factors.map((factor) => <li key={factor.code}>
                {factor.maximum > 0 && <strong>{factor.points}/{factor.maximum} points: </strong>}{factor.reason}
              </li>)}</ul>
              <details>
                <summary>Recorded checks and unavailable trust signals</summary>
                <p>Active donor account. Donor confirmed unused sealed units.
                  Current manual safety review valid until {new Date(match.trust.safetyReviewValidUntil).toLocaleString()}.
                  The local recall registry was checked for this snapshot, not a live regulatory feed.</p>
                <p>Organization: not recorded. Donor reputation: not available.</p>
                <p>{match.trust.notice}</p>
              </details>
              <Link className="btn-small edit" to={`/donations/${listing._id}`}>Review listing and safety details</Link>
            </article>
          })}</div>}
        </section>}
      </main>
    </div>
  )
}
