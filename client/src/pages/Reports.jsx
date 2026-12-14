import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Sidebar } from '../components/Sidebar'
import { authenticatedRequest } from '../api'
import '../styles/MedicinesList.css'
import '../styles/Moderation.css'

const categoriesByType = {
  User: ['Harassment', 'Fraud', 'InaccurateProfile', 'Privacy', 'Other'],
  Listing: ['Fraud', 'UnsafeListing', 'Privacy', 'Other'],
  Review: ['Harassment', 'Privacy', 'InappropriateReview', 'Other'],
}

export function ReportForm() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const targetType = params.get('type') || ''
  const targetId = params.get('id') || ''
  const categories = categoriesByType[targetType] || []
  const [categorySelections, setCategorySelections] = useState({})
  const category = categories.includes(categorySelections[targetType])
    ? categorySelections[targetType]
    : categories[0] || ''
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await authenticatedRequest('/moderation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetType, targetId, category, description }),
      })
      navigate('/reports/mine')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="dashboard-layout">
      <Sidebar />
      <main className="medicines-main moderation-page">
        <header className="medicines-header">
          <div><p className="moderation-eyebrow">COMMUNITY SAFETY</p><h1>Report {targetType.toLowerCase() || 'content'}</h1>
            <p>Reports are private and reviewed by authorized administrators.</p></div>
          <Link className="moderation-header-link" to="/reports/mine">My reports</Link>
        </header>
        {error && <p className="error" role="alert">{error}</p>}
        {!categories.length || !targetId ? <section className="moderation-panel">
          <h2>Report target unavailable</h2><p>Open a user profile, donation listing, or published review to report it.</p>
        </section> : (
          <form className="moderation-panel moderation-form" onSubmit={submit}>
            <p className="moderation-privacy">Describe the specific concern. Do not include health, medicine, contact, or other sensitive personal information.</p>
            <label>Reason
              <select value={category} onChange={(event) => setCategorySelections((current) => ({
                ...current, [targetType]: event.target.value,
              }))}>
                {categories.map((value) => <option key={value}>{value}</option>)}
              </select>
            </label>
            <label>Details (20-1000 characters)
              <textarea required minLength={20} maxLength={1000} rows="5" value={description}
                onChange={(event) => setDescription(event.target.value)} />
            </label>
            <button type="submit" disabled={busy}>{busy ? 'Submitting...' : 'Submit private report'}</button>
          </form>
        )}
      </main>
    </div>
  )
}

export function MyReports() {
  const [data, setData] = useState(null)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    async function load() {
      setLoading(true)
      setError('')
      try {
        const result = await authenticatedRequest(`/moderation/mine?page=${page}`, { signal: controller.signal })
        if (active) setData(result)
      } catch (err) {
        if (active && err.name !== 'AbortError') setError(err.message)
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => { active = false; controller.abort() }
  }, [page, refresh])

  return (
    <div className="dashboard-layout">
      <Sidebar />
      <main className="medicines-main moderation-page">
        <header className="medicines-header">
          <div><p className="moderation-eyebrow">COMMUNITY SAFETY</p><h1>My reports</h1><p>Only you and authorized administrators can see report details.</p></div>
          <button type="button" disabled={loading} onClick={() => setRefresh((value) => value + 1)}>Refresh</button>
        </header>
        {error && <p className="error" role="alert">Unable to load your reports: {error} Refresh to try again.</p>}
        {loading ? <p role="status">Loading your reports...</p> : !error && data?.page === page && <>
          <p>{data.total} report(s)</p>
          {data.reports.length === 0 ? <section className="moderation-panel">
            <h2>{data.total ? 'No reports on this page' : 'No reports submitted'}</h2><p>Reports you submit from a profile, listing, or review appear here.</p>
          </section> : data.reports.map((report) => (
            <article className="moderation-panel" key={report._id}>
              <header className="moderation-heading">
                <div><h2>{report.targetType} report · {report.category}</h2>
                  <p>Submitted {new Date(report.createdAt).toLocaleString()}</p></div>
                <span className={`moderation-state ${report.status.toLowerCase()}`}>{report.status}</span>
              </header>
              <p className="moderation-report-text">{report.description}</p>
              {report.resolutionReason && <p>Outcome: {report.resolutionReason}</p>}
            </article>
          ))}
          {(data.total > data.pageSize || data.page > 1) && <div className="donation-actions moderation-pagination" aria-label="Your report pages">
            <button type="button" disabled={data.page === 1} onClick={() => setPage((value) => value - 1)}>Previous</button>
            <span>Page {data.page}</span>
            <button type="button" disabled={data.page * data.pageSize >= data.total}
              onClick={() => setPage((value) => value + 1)}>Next</button>
          </div>}
        </>}
      </main>
    </div>
  )
}
