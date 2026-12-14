import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { Sidebar } from '../components/Sidebar'
import { Button } from '../components/Button'
import { authenticatedRequest } from '../api'
import { useAuth } from '../contexts/AuthContext'
import '../styles/MedicinesList.css'
import '../styles/AdminDashboard.css'

const operations = [
  { title: 'User management & abuse reports', description: 'Search accounts, review reports, and manage account status.', path: '/admin/moderation', key: 'reports' },
  { title: 'Organization verification', description: 'Review organization applications and verification documents.', path: '/admin/organizations', key: 'organizations' },
  { title: 'Donation safety queue', description: 'Review donation safety checks and flagged inventory.', path: '/safety/reviews', key: 'safety' },
  { title: 'Recall management', description: 'Create and update platform recall notices.', path: '/recalls', key: 'recalls' },
  { title: 'Trust review moderation', description: 'Review submitted feedback and publish or hide reviews.', path: '/admin/trust-reviews', key: 'reviews' },
  { title: 'Donation monitoring', description: 'Inspect donation listings and handover activity.', path: '/donations', key: 'donations' },
  { title: 'Request monitoring', description: 'Inspect medicine requests and transaction states.', path: '/requests', key: 'requests' },
  { title: 'Inventory & expiry', description: 'View impact and donation analytics.', path: '/impact', key: 'inventory' },
  { title: 'Trust events', description: 'Investigate suspicious activity signals.', path: '/admin/moderation', key: 'trustEvents' },
]

const auditEntityTypes = ['', 'Account', 'Organization', 'AbuseReport', 'Review', 'Recall', 'SafetyReview', 'TrustEvent', 'SecurityEvent']

function formatDate(value) {
  return value ? new Date(value).toLocaleString() : 'Not run yet'
}

function MetricCard({ label, value, note, href }) {
  const content = <>
    <span>{label}</span>
    <strong>{value}</strong>
    {note && <small>{note}</small>}
  </>
  return href ? <Link className="mc-card admin-metric" to={href}>{content}</Link>
    : <article className="mc-card admin-metric">{content}</article>
}

export function AdminDashboard() {
  const { user } = useAuth()
  const authorized = ['ADMIN', 'SUPERADMIN'].includes(user?.role)
  const [overview, setOverview] = useState(null)
  const [audit, setAudit] = useState(null)
  const [loading, setLoading] = useState(true)
  const [auditLoading, setAuditLoading] = useState(true)
  const [error, setError] = useState('')
  const [auditError, setAuditError] = useState('')
  const [overviewRefresh, setOverviewRefresh] = useState(0)
  const [auditRefresh, setAuditRefresh] = useState(0)
  const [page, setPage] = useState(1)
  const [entityType, setEntityType] = useState('')
  const [searchText, setSearchText] = useState('')
  const [search, setSearch] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')

  useEffect(() => {
    if (!authorized) return
    let active = true
    const controller = new AbortController()
    async function load() {
      setLoading(true)
      setError('')
      try {
        const result = await authenticatedRequest('/admin/overview', { signal: controller.signal })
        if (active) setOverview(result)
      } catch (requestError) {
        if (active && requestError.name !== 'AbortError') setError(requestError.message)
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => { active = false; controller.abort() }
  }, [authorized, overviewRefresh])

  useEffect(() => {
    if (!authorized) return
    let active = true
    const controller = new AbortController()
    async function load() {
      setAuditLoading(true)
      setAuditError('')
      const query = new URLSearchParams({ page: String(page) })
      if (entityType) query.set('entityType', entityType)
      if (search) query.set('search', search)
      if (fromDate) query.set('from', new Date(fromDate).toISOString())
      if (toDate) query.set('to', new Date(toDate).toISOString())
      try {
        const result = await authenticatedRequest(`/admin/audit?${query}`, { signal: controller.signal })
        if (active) setAudit(result)
      } catch (requestError) {
        if (active && requestError.name !== 'AbortError') setAuditError(requestError.message)
      } finally {
        if (active) setAuditLoading(false)
      }
    }
    load()
    return () => { active = false; controller.abort() }
  }, [authorized, page, entityType, search, fromDate, toDate, auditRefresh])

  function submitAuditSearch(event) {
    event.preventDefault()
    setPage(1)
    setSearch(searchText.trim())
  }

  if (!authorized) return <Navigate to="/unauthorized" replace />
  const platform = overview?.platform
  const requestCounts = platform?.requests || {}
  const openReports = (platform?.abuseReports?.Open || 0) + (platform?.abuseReports?.InReview || 0)
  const pendingReviews = platform?.reviews?.Pending || 0

  return (
    <div className="dashboard-layout">
      <Sidebar />
      <main className="medicines-main admin-dashboard">
        <header className="medicines-header">
          <div>
            <p className="admin-eyebrow">ADMINISTRATION</p>
            <h1>Admin dashboard</h1>
            <p>Platform operations, moderation queues, and system status in one place.</p>
            {!error && overview && <small>Updated {formatDate(overview.generatedAt)}</small>}
          </div>
          <Button disabled={loading} onClick={() => setOverviewRefresh((value) => value + 1)}>Refresh overview</Button>
        </header>
        {error && <p className="mc-alert mc-alert--error" role="alert">Unable to load platform overview: {error} Refresh to try again.</p>}
        {loading ? <p className="mc-loading" role="status">Loading platform overview...</p> : !error && platform &&
          <section className="admin-section">
            <h2>Platform statistics</h2>
            <div className="admin-metrics">
              <MetricCard label="Total users" value={platform.users.total}
                note={`${platform.users.active} active · ${platform.users.suspended} suspended`} href="/admin/moderation" />
              <MetricCard label="Organizations" value={platform.organizations.total}
                note={`${platform.organizations.pendingVerification} pending verification`} href="/admin/organizations" />
              <MetricCard label="Inventory records" value={platform.inventory.medicines}
                note={`${platform.inventory.units} units recorded`} href="/impact" />
              <MetricCard label="Expiring within 30 days" value={platform.inventory.expiringWithin30Days}
                note={`${platform.inventory.expired} expired records`} href="/impact" />
              <MetricCard label="Completed donations" value={platform.donations.completed}
                note={`${platform.donations.completedUnits} medicine units`} href="/impact" />
              <MetricCard label="Active listings" value={platform.donations.activeListings}
                note={`${platform.donations.availableListedUnits} units currently available`} href="/donations" />
              <MetricCard label="Pending requests" value={requestCounts.Pending || 0} href="/requests" />
              <MetricCard label="Open abuse reports" value={openReports} href="/admin/moderation" />
              <MetricCard label="Reviews awaiting moderation" value={pendingReviews} href="/admin/trust-reviews" />
              <MetricCard label="Active recalls" value={platform.recalls.Active || 0} href="/recalls" />
              <MetricCard label="Trust events" value={platform.trustEvents} href="/admin/moderation" />
              <MetricCard label="Security events" value={platform.securityEvents} />
            </div>
          </section>
        }

          <section className="admin-section">
            <h2>Management areas</h2>
            <div className="admin-operations">
              {operations.map((operation) => (
                <Link className="mc-card admin-operation" key={operation.key} to={operation.path}>
                  <h3>{operation.title}</h3>
                  <p>{operation.description}</p>
                  <span>Open queue →</span>
                </Link>
              ))}
            </div>
          </section>

          {!loading && !error && platform &&
          <section className="admin-section">
            <h2>System health &amp; background jobs</h2>
            <div className="admin-system-status">
              <article className="mc-card"><span>Database</span><strong className={`admin-health ${overview.system.database}`}>
                {overview.system.database}</strong></article>
              <article className="mc-card"><span>API process uptime</span><strong>{overview.system.uptimeSeconds.toLocaleString()} seconds</strong></article>
              <article className="mc-card"><span>Last health check</span><strong>{formatDate(overview.system.checkedAt)}</strong></article>
            </div>
            <div className="admin-jobs">
              {overview.system.backgroundJobs.length === 0
                ? <p>No background monitors have registered in this process.</p>
                : overview.system.backgroundJobs.map((job) => (
                  <article className="mc-card admin-job" key={job.name}>
                    <div><h3>{job.name}</h3>
                      <p>Interval: {Math.round(job.intervalMs / 1000)} seconds · Status: {job.status}
                        {job.running ? ' · Running now' : ''}</p>
                    </div>
                    <div><span>Last success</span><strong>{formatDate(job.lastCompletedAt)}</strong></div>
                    <div><span>Last error</span><strong>{job.lastError ? formatDate(job.lastErrorAt) : 'None recorded'}</strong>
                      {job.lastError && <small>{job.lastError}</small>}</div>
                  </article>
                ))}
            </div>
          </section>
          }

          <section className="admin-section">
            <header className="admin-audit-heading">
              <div><h2>Audit log explorer</h2>
                <p>Administrative changes and trust/safety events across the platform.</p></div>
              <Button disabled={auditLoading} onClick={() => setAuditRefresh((value) => value + 1)}>Refresh logs</Button>
            </header>
            <form className="admin-audit-filters" onSubmit={submitAuditSearch}>
              <label>Event type
                <select className="mc-field" value={entityType} onChange={(event) => { setPage(1); setEntityType(event.target.value) }}>
                  {auditEntityTypes.map((type) => <option key={type} value={type}>{type || 'All events'}</option>)}
                </select>
              </label>
              <label>Search action, reason, actor, or record ID
                <input className="mc-field" value={searchText} maxLength={100} onChange={(event) => setSearchText(event.target.value)} />
              </label>
              <label>From
                <input className="mc-field" type="datetime-local" value={fromDate}
                  onChange={(event) => { setPage(1); setFromDate(event.target.value) }} />
              </label>
              <label>To
                <input className="mc-field" type="datetime-local" value={toDate}
                  onChange={(event) => { setPage(1); setToDate(event.target.value) }} />
              </label>
              <Button type="submit">Search</Button>
            </form>
            {auditError && <p className="mc-alert mc-alert--error" role="alert">Unable to load audit entries: {auditError} Refresh logs to try again.</p>}
            {auditLoading ? <p className="mc-loading" role="status">Loading audit entries...</p> : !auditError && audit && <>
              <p>{audit.total} event(s) · Page {audit.page}</p>
              {audit.entries.length === 0 ? <p>No audit events match the current filters.</p> :
                <div className="mc-table-wrap admin-audit-table-wrap" role="region" aria-label="Audit entries" tabIndex={0}>
                  <table className="mc-table admin-audit-table">
                    <thead><tr><th>Time</th><th>Type</th><th>Action</th><th>Actor ID</th><th>Record ID</th><th>Reason / details</th></tr></thead>
                    <tbody>{audit.entries.map((entry) => (
                      <tr key={entry._id}>
                        <td>{formatDate(entry.createdAt)}</td>
                        <td>{entry.entityType}</td>
                        <td>{entry.action}</td>
                        <td>{entry.actorId || 'System'}</td>
                        <td>{entry.entityId}</td>
                        <td>{entry.reason || '—'}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>}
              {audit.total > audit.pageSize && <div className="admin-audit-pagination" aria-label="Audit log pages">
                <Button disabled={audit.page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button>
                <span>Page {audit.page}</span>
                <Button disabled={audit.page * audit.pageSize >= audit.total}
                  onClick={() => setPage((value) => value + 1)}>Next</Button>
              </div>}
            </>}
          </section>
      </main>
    </div>
  )
}
