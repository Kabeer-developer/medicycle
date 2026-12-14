import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { Sidebar } from '../components/Sidebar'
import { useAuth } from '../contexts/AuthContext'
import { authenticatedRequest } from '../api'
import '../styles/MedicinesList.css'
import '../styles/DonationMarketplace.css'
import '../styles/Recall.css'

const initialForm = {
  reference: '', medicineName: '', matchBy: 'Brand', manufacturer: '', strength: '', form: '',
  allBatches: false, batches: '', severity: 'Unclassified', reason: '', sourceName: '', sourceUrl: '',
  noticeDate: '', status: 'Active', changeReason: '', version: 0,
}

export function RecallForm() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const admin = ['ADMIN', 'SUPERADMIN'].includes(user?.role)
  const [form, setForm] = useState(initialForm)
  const [loading, setLoading] = useState(Boolean(id))
  const [loadedId, setLoadedId] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!id || !admin) return
    let active = true
    const controller = new AbortController()
    async function load() {
      setLoading(true)
      setError('')
      try {
        const recall = await authenticatedRequest(`/recalls/${id}`, { signal: controller.signal })
        if (active) {
          setForm({
            ...initialForm, ...Object.fromEntries(Object.keys(initialForm).filter((key) => key in recall).map((key) => [key, recall[key]])),
            batches: recall.batchNumbers.join('\n'), noticeDate: recall.noticeDate.slice(0, 10),
          })
          setLoadedId(id)
        }
      } catch (err) {
        if (active && err.name !== 'AbortError') setError(err.message)
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => { active = false; controller.abort() }
  }, [id, admin])

  function change(key, value) { setForm((current) => ({ ...current, [key]: value })) }
  async function submit(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    const { batches, version, ...body } = form
    body.batchNumbers = form.allBatches ? [] : batches.split(/[\n,]+/).map((value) => value.trim()).filter(Boolean)
    if (id) body.version = version
    try {
      const recall = await authenticatedRequest(id ? `/recalls/${id}` : '/recalls', {
        method: id ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      })
      navigate(`/recalls/${recall._id}`)
    } catch (err) {
      setError(err.message)
    } finally { setSaving(false) }
  }
  if (!admin) return <Navigate to="/unauthorized" replace />
  return (
    <div className="dashboard-layout"><Sidebar /><main className="medicines-main donation-page workflow-page recall-page">
      <Link className="recall-back" to={id ? `/recalls/${id}` : '/recalls'}>Back to recalls</Link>
      <header className="medicines-header"><div><p className="workflow-eyebrow">SAFETY &amp; RECALLS</p>
        <h1>{id ? 'Edit recall notice' : 'Create recall notice'}</h1></div></header>
      <p className="donation-notice">Copy the exact product scope from an authoritative source. Brand matching uses the
        medicine name; generic matching uses the generic name. Manufacturer is always checked.
        Blank strength/form applies across strengths/forms; all batches must be explicitly selected.
        Matching ignores case and repeated spaces, not spelling differences. Select severity from the source; do not infer it.
        Every change is audited. Resolve notices rather than deleting history. No source URL is automatically fetched.</p>
      {error && <p role="alert" className="error">{error}</p>}
      {loading ? <p role="status">Loading notice...</p> : (!id || loadedId === id) && (
        <form className="safety-review-form donation-detail" onSubmit={submit}>
          {[
            ['reference', 'Notice reference', 'text', 200], ['medicineName', 'Medicine or generic name', 'text', 200],
            ['manufacturer', 'Manufacturer', 'text', 200], ['strength', 'Strength (optional scope)', 'text', 200],
            ['sourceName', 'Source organization', 'text', 200], ['sourceUrl', 'Source notice URL', 'url', 2000],
            ['noticeDate', 'Notice date (UTC)', 'date', undefined],
          ].map(([key, label, type, limit]) => <label key={key} htmlFor={`recall-${key}`}>{label}
            <input id={`recall-${key}`} type={type} maxLength={limit} required={key !== 'strength'} disabled={saving}
              value={form[key]} onChange={(event) => change(key, event.target.value)} />
          </label>)}
          {[
            ['matchBy', 'Name matching', ['Brand', 'Generic']],
            ['form', 'Form scope', ['', 'Tablet', 'Capsule', 'Liquid', 'Injection', 'Topical', 'Other']],
            ['severity', 'Recall severity', ['Unclassified', 'Class I', 'Class II', 'Class III']],
            ['status', 'Notice status', id ? ['Active', 'Resolved'] : ['Active']],
          ].map(([key, label, values]) => <label key={key} htmlFor={`recall-${key}`}>{label}
            <select id={`recall-${key}`} value={form[key]} disabled={saving}
              onChange={(event) => change(key, event.target.value)}>
              {values.map((value) => <option key={value} value={value}>{value || 'All forms'}</option>)}
            </select>
          </label>)}
          <label className="donation-confirm">
            <input type="checkbox" checked={form.allBatches} disabled={saving}
              onChange={(event) => setForm((current) => ({ ...current, allBatches: event.target.checked, batches: '' }))} />
            This notice affects all batches within the product scope
          </label>
          {!form.allBatches && <label htmlFor="recall-batches">Affected batch numbers (one per line or comma-separated)
            <textarea id="recall-batches" rows="4" required value={form.batches} disabled={saving}
              onChange={(event) => change('batches', event.target.value)} />
          </label>}
          {[
            ['reason', 'Recall reason / source instructions'], ['changeReason', 'Reason for this record change'],
          ].map(([key, label]) => <label key={key} htmlFor={`recall-${key}`}>{label}
            <textarea id={`recall-${key}`} required rows="4" maxLength="2000" value={form[key]} disabled={saving}
              onChange={(event) => change(key, event.target.value)} />
          </label>)}
          <button type="submit" className="btn-small edit" disabled={saving}>{saving ? 'Saving...' : 'Save recall notice'}</button>
        </form>
      )}
    </main></div>
  )
}
