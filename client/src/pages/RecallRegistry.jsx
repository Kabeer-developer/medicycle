import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Sidebar } from '../components/Sidebar'
import { useAuth } from '../contexts/AuthContext'
import { authenticatedRequest } from '../api'
import '../styles/MedicinesList.css'
import '../styles/DonationMarketplace.css'
import '../styles/Recall.css'

export function RecallNotice({ recall }) {
  return (
    <article className="donation-detail recall-notice-card">
      <div className="recall-card-heading">
        <h2><Link to={`/recalls/${recall._id}`}>{recall.medicineName}</Link></h2>
        <span className={`recall-status ${recall.status?.toLowerCase()}`}>{recall.status}</span>
      </div>
      <p><strong>{recall.severity}</strong> | Notice: {recall.reference}</p>
      <p>{recall.matchBy} name match | Manufacturer: {recall.manufacturer}
        {recall.strength && ` | Strength: ${recall.strength}`}{recall.form && ` | Form: ${recall.form}`}</p>
      <p>Affected batches: {recall.allBatches ? 'All batches' : recall.batchNumbers.join(', ')}</p>
      <p className="donation-description">{recall.reason}</p>
      <p>Source: <a href={recall.sourceUrl} target="_blank" rel="noreferrer">{recall.sourceName}</a>
        {' | '}Notice date (UTC): {recall.noticeDate.slice(0, 10)}</p>
      {recall.notificationsPending && <p role="status">Notification delivery pending; safety checks already use the current notice.</p>}
    </article>
  )
}

export function RecallRegistry() {
  const { user } = useAuth()
  const admin = ['ADMIN', 'SUPERADMIN'].includes(user?.role)
  const [params, setParams] = useSearchParams()
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [refresh, setRefresh] = useState(0)
  const query = params.toString()
  useEffect(() => {
    let active = true
    const controller = new AbortController()
    async function load() {
      setLoading(true)
      setError('')
      try {
        const data = await authenticatedRequest(`/recalls?${query}`, { signal: controller.signal })
        if (active) setResult(data)
      } catch (err) {
        if (active && err.name !== 'AbortError') setError(err.message)
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => { active = false; controller.abort() }
  }, [query, refresh])

  function filter(key, value) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    if (key !== 'page') next.delete('page')
    setParams(next, { replace: true })
  }
  function clearFilters() {
    const next = new URLSearchParams(params)
    for (const key of ['search', 'status', 'severity', 'page']) next.delete(key)
    setParams(next, { replace: true })
  }
  return (
    <div className="dashboard-layout"><Sidebar /><main className="medicines-main donation-page workflow-page recall-page">
      <header className="medicines-header"><div><p className="workflow-eyebrow">SAFETY &amp; RECALLS</p>
        <h1>Medicine Recall Registry</h1><p>Search administrator-entered recall notices.</p></div>
        <div className="donation-actions">
          <Link to="/recall-alerts">My recall alerts</Link>
          {admin && <Link className="btn-add-medicine" to="/recalls/new">Create recall notice</Link>}
        </div>
      </header>
      <p className="donation-notice">Administrator-entered source notices, not a live regulatory feed.
        No matching record does not prove a medicine is safe. Active matches prevent donation at every severity.
        Missing details that could match a notice require review. Follow the source notice and consult a pharmacist about affected stock.</p>
      <div className="medicines-filters">
        <input className="filter-input" aria-label="Search recalls" maxLength="200" placeholder="Medicine, manufacturer, batch or reference"
          value={params.get('search') || ''} onChange={(event) => filter('search', event.target.value)} />
        <select className="filter-select" aria-label="Recall status" value={params.get('status') || ''}
          onChange={(event) => filter('status', event.target.value)}>
          <option value="">All statuses</option><option>Active</option><option>Resolved</option>
        </select>
        <select className="filter-select" aria-label="Recall severity" value={params.get('severity') || ''}
          onChange={(event) => filter('severity', event.target.value)}>
          <option value="">All severities</option>
          {['Class I', 'Class II', 'Class III', 'Unclassified'].map((value) => <option key={value}>{value}</option>)}
        </select>
        <button className="recall-control" type="button" disabled={loading} onClick={() => setRefresh((value) => value + 1)}>Refresh</button>
      </div>
      {loading ? <p role="status">Loading recall notices...</p> : error ? <p role="alert" className="error">{error}</p> : result && <>
        <p>{result.total} notice(s)</p>
        {result.recalls.map((recall) => <RecallNotice key={recall._id} recall={recall} />)}
        {!result.total && <div className="empty-state recall-empty"><h2>No matching local notices</h2>
          <p>This is not a safety clearance.</p>
          {(params.get('search') || params.get('status') || params.get('severity')) &&
            <button type="button" className="recall-control" onClick={clearFilters}>Clear filters</button>}
        </div>}
        <div className="donation-actions workflow-pagination" aria-label="Recall pages">
          <button type="button" disabled={result.page === 1} onClick={() => filter('page', String(result.page - 1))}>Previous</button>
          <span>Page {result.page}</span>
          <button type="button" disabled={result.page * result.pageSize >= result.total}
            onClick={() => filter('page', String(result.page + 1))}>Next</button>
        </div>
      </>}
    </main></div>
  )
}

export function RecallDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const admin = ['ADMIN', 'SUPERADMIN'].includes(user?.role)
  const [recall, setRecall] = useState(null)
  const [history, setHistory] = useState([])
  const [affected, setAffected] = useState(null)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    let active = true
    const controller = new AbortController()
    const options = { signal: controller.signal }
    async function load() {
      setLoading(true)
      setError('')
      try {
        const [notice, revisions, impact] = await Promise.all([
          authenticatedRequest(`/recalls/${id}`, options),
          admin ? authenticatedRequest(`/recalls/${id}/history`, options) : Promise.resolve([]),
          admin ? authenticatedRequest(`/recalls/${id}/affected?page=${page}`, options) : Promise.resolve(null),
        ])
        if (active) { setRecall(notice); setHistory(revisions); setAffected(impact) }
      } catch (err) {
        if (active && err.name !== 'AbortError') setError(err.message)
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => { active = false; controller.abort() }
  }, [id, admin, page, refresh])

  return (
    <div className="dashboard-layout"><Sidebar /><main className="medicines-main donation-page workflow-page recall-page">
      <Link className="recall-back" to="/recalls">Back to recall registry</Link>
      <header className="medicines-header"><div><p className="workflow-eyebrow">SAFETY &amp; RECALLS</p>
        <h1>Recall notice details</h1></div>
        <button className="recall-control" type="button" disabled={loading} onClick={() => setRefresh((value) => value + 1)}>Refresh notice</button>
      </header>
      {loading ? <p role="status">Loading recall...</p> : error ? <p className="error" role="alert">{error}</p> : recall && <>
        <RecallNotice recall={recall} />
        {recall.status === 'Resolved' && <p className="donation-notice">Resolved notices no longer impose an automatic recall block.
          All other safety and manual verification requirements still apply. Resolution is not a medical clearance.</p>}
        {admin && <>
          <Link className="btn-small edit" to={`/recalls/${id}/edit`}>Edit or resolve notice</Link>
          <h2>Affected inventory and listings</h2>
          <p>Current label matches: {affected.total}. Private donor account details are not shown.
            Missing label information is shown as a potential match, not a confirmed recall.</p>
          {affected.medicines.map((medicine) => <article className="donation-detail" key={medicine.medicineId}>
            <h3>{medicine.medicineName}</h3><p>Batch: {medicine.batchNumber || 'Missing'} | {medicine.match}</p>
            {medicine.listings.length ? medicine.listings.map((listing) => <p key={listing._id}>
              Listing {listing._id} | {listing.quantity} units | {listing.restriction}
            </p>) : <p>No active stored donation listing.</p>}
          </article>)}
          <div className="donation-actions workflow-pagination" aria-label="Affected inventory pages">
            <button type="button" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>Previous affected page</button>
            <span>Page {page}</span>
            <button type="button" disabled={page * affected.pageSize >= affected.total}
              onClick={() => setPage((value) => value + 1)}>Next affected page</button>
          </div>
          <h2>Recall audit history</h2>
          {history.map((revision) => <details className="donation-detail" key={revision.version}>
            <summary>Revision {revision.version + 1}: {revision.status} | {new Date(revision.changedAt).toLocaleString()}</summary>
            <p className="donation-description">Change reason: {revision.changeReason}</p>
            <p>Recorded by administrator ID: {revision.changedBy}</p>
            <RecallNotice recall={{ ...revision, _id: id }} />
          </details>)}
        </>}
      </>}
    </main></div>
  )
}
