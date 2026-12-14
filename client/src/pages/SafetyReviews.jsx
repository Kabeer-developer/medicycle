import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { Sidebar } from '../components/Sidebar'
import { SafetyAssessment } from '../components/SafetyAssessment'
import { authenticatedRequest } from '../api'
import '../styles/MedicinesList.css'
import '../styles/DonationMarketplace.css'

function ReviewCard({ medicine, onSaved }) {
  const [recall, setRecall] = useState('Unknown')
  const [restriction, setRestriction] = useState('Unknown')
  const [evidence, setEvidence] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    if (!confirmed) return
    setSaving(true)
    setError('')
    try {
      await authenticatedRequest(`/safety/reviews/${medicine._id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recall, restriction, evidence, version: medicine.__v }),
      })
      onSaved()
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  return (
    <article className="donation-detail">
      <h2>{medicine.name}</h2>
      <dl className="donation-info">{[
        ['Generic', medicine.genericName], ['Strength', medicine.strength], ['Form', medicine.form],
        ['Manufacturer', medicine.manufacturer], ['Batch', medicine.batchNumber],
        ['Expiry (UTC)', medicine.expiryDate?.slice(0, 10)], ['Packaging', medicine.packagingCondition],
      ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || 'Missing'}</dd></div>)}</dl>
      <SafetyAssessment safety={medicine.safety} />
      {medicine.verification && <p className="donation-description">
        Previous verification: Recall {medicine.verification.recall}; restriction {medicine.verification.restriction}.
        {' '}{medicine.verification.evidence}
      </p>}
      {error && <p role="alert" className="error">{error}</p>}
      <form className="safety-review-form" onSubmit={submit}>
        <label>Recall check
          <select value={recall} disabled={saving} onChange={(event) => setRecall(event.target.value)}>
            <option value="Unknown">Unresolved / not checked</option>
            <option value="Clear">No applicable recall found in checked sources</option>
            <option value="Blocked">Recalled / block donation</option>
          </select>
        </label>
        <label>Restriction check
          <select value={restriction} disabled={saving} onChange={(event) => setRestriction(event.target.value)}>
            <option value="Unknown">Unresolved / not checked</option>
            <option value="Clear">Permitted under checked donation rules</option>
            <option value="Blocked">Restricted / block donation</option>
          </select>
        </label>
        <label>Evidence and policy basis (20-2000 characters)
          <textarea required minLength="20" maxLength="2000" rows="4" value={evidence} disabled={saving}
            placeholder="Record sources/references, jurisdiction, exact product/batch checked, and the basis for both decisions. Do not enter patient information."
            onChange={(event) => setEvidence(event.target.value)} />
        </label>
        <label className="donation-confirm">
          <input required type="checkbox" checked={confirmed} disabled={saving}
            onChange={(event) => setConfirmed(event.target.checked)} />
          I verified these exact label details against current applicable sources. Unknown results must remain unresolved.
        </label>
        <button className="btn-small edit" type="submit" disabled={saving || !confirmed}>
          {saving ? 'Saving...' : 'Record verification'}
        </button>
      </form>
    </article>
  )
}

export function SafetyReviews() {
  const { user } = useAuth()
  const allowed = ['ADMIN', 'SUPERADMIN'].includes(user?.role)
  const [page, setPage] = useState(1)
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    if (!allowed) return
    let active = true
    const controller = new AbortController()
    async function load() {
      setLoading(true)
      setError('')
      try {
        const data = await authenticatedRequest(`/safety/reviews?page=${page}`, { signal: controller.signal })
        if (active) setResult(data)
      } catch (err) {
        if (active && err.name !== 'AbortError') setError(err.message)
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => { active = false; controller.abort() }
  }, [allowed, page, refresh])

  if (!allowed) return <Navigate to="/unauthorized" replace />
  return (
    <div className="dashboard-layout"><Sidebar />
      <main className="medicines-main donation-page workflow-page safety-page">
        <header className="medicines-header"><div><p className="workflow-eyebrow">ADMINISTRATION</p>
          <h1>Donation Safety Reviews</h1><p>Review medicine details and record verification decisions.</p></div>
          <button type="button" className="btn-small edit" disabled={loading}
            onClick={() => setRefresh((value) => value + 1)}>Refresh reviews</button>
        </header>
        <p className="donation-notice">All donation stock needs a current manual recall and restriction verification.
          Clear results last seven days and are invalidated by changes to medicine identity, batch, expiry, or packaging.
          Known blocks persist until explicitly resolved. Incomplete data still prevents publication.
          Do not mark a check clear without checking appropriate regulatory and donation rules.
          There is no live recall feed. These verifications do not certify medical suitability.</p>
        <p>The local recall registry is checked separately. Manual clear results cannot override an active registry match.</p>
        {loading ? <p role="status">Loading reviews...</p> : error ? <p className="error" role="alert">{error}</p> : result && <>
          <p>{result.total} inventory record(s) marked for donation.</p>
          {!result.medicines.length && <div className="empty-state">
            <h2>{result.total ? 'No inventory records on this page' : 'No inventory records to review'}</h2>
            <p>Records marked for donation will appear here.</p>
          </div>}
          {result.medicines.map((medicine) => <ReviewCard key={`${medicine._id}-${medicine.__v}`}
            medicine={medicine} onSaved={() => setRefresh((value) => value + 1)} />)}
          <div className="donation-actions workflow-pagination" aria-label="Safety review pages">
            <button type="button" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>Previous</button>
            <span>Page {page}</span>
            <button type="button" disabled={page * result.pageSize >= result.total}
              onClick={() => setPage((value) => value + 1)}>Next</button>
          </div>
        </>}
      </main>
    </div>
  )
}
