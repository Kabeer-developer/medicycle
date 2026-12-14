import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { Sidebar } from '../components/Sidebar'
import { authenticatedRequest } from '../api'
import { useAuth } from '../contexts/AuthContext'
import '../styles/MedicinesList.css'
import '../styles/Moderation.css'

const reportStatuses = ['Open', 'InReview', 'Resolved', 'Dismissed']
const severities = ['', 'Info', 'Warning', 'High']

function userActions(subject, moderator) {
  if (!subject || subject.status === 'deactivated' ||
      String(subject._id) === String(moderator?.id) ||
      (subject.role !== 'USER' && moderator?.role !== 'SUPERADMIN')) return []
  return [
    subject.moderationStatus === 'Flagged' ? 'Unflag' : 'Flag',
    ...(subject.status === 'active' ? ['Suspend', 'Deactivate'] : ['Reactivate', 'Deactivate']),
  ]
}

export function AbuseModeration() {
  const { user } = useAuth()
  const [mode, setMode] = useState('reports')
  const [status, setStatus] = useState('Open')
  const [severity, setSeverity] = useState('')
  const [page, setPage] = useState(1)
  const [accountSearch, setAccountSearch] = useState('')
  const [accountQuery, setAccountQuery] = useState('')
  const [loaded, setLoaded] = useState(null)
  const [reasons, setReasons] = useState({})
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const requestKey = JSON.stringify([mode, status, severity, accountQuery, page, refresh])
  const data = loaded?.key === requestKey ? loaded.result : null

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    async function load() {
      setLoading(true)
      setLoadError('')
      try {
        const query = new URLSearchParams({ page: String(page) })
        if (mode === 'reports') query.set('status', status)
        else if (mode === 'events' && severity) query.set('severity', severity)
        else if (mode === 'users') query.set('search', accountQuery)
        const resource = { reports: 'reports', events: 'events', users: 'users' }[mode]
        const result = await authenticatedRequest(
          `/moderation/admin/${resource}?${query}`, { signal: controller.signal }
        )
        if (active) setLoaded({ key: requestKey, result })
      } catch (err) {
        if (active && err.name !== 'AbortError') setLoadError(err.message)
      } finally {
        if (active) setLoading(false)
      }
    }
    if (['ADMIN', 'SUPERADMIN'].includes(user?.role)) load()
    return () => { active = false; controller.abort() }
  }, [mode, status, severity, accountQuery, page, refresh, requestKey, user?.role])

  async function reportAction(report, action) {
    const reason = reasons[report._id]?.trim() || ''
    if (reason.length < 10) {
      setError('Enter an investigation or resolution reason with at least 10 characters.')
      return
    }
    setBusy(report._id)
    setError('')
    try {
      await authenticatedRequest(`/moderation/admin/reports/${report._id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, reason, version: report.version }),
      })
      setRefresh((value) => value + 1)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  async function userAction(subject, reasonKey, action) {
    if (action === 'Deactivate' &&
        !window.confirm(`Permanently deactivate ${subject.displayName}'s account? This cannot be undone.`)) return
    const reason = reasons[reasonKey]?.trim() || ''
    if (reason.length < 10) {
      setError('Enter a moderation reason with at least 10 characters.')
      return
    }
    setBusy(`${reasonKey}:${action}`)
    setError('')
    try {
      await authenticatedRequest(`/moderation/admin/users/${subject._id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, reason, version: subject.version }),
      })
      setRefresh((value) => value + 1)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  function searchAccounts(event) {
    event.preventDefault()
    setPage(1)
    setAccountQuery(accountSearch.trim())
  }

  if (!['ADMIN', 'SUPERADMIN'].includes(user?.role)) return <Navigate to="/unauthorized" replace />

  return (
    <div className="dashboard-layout">
      <Sidebar />
      <main className="medicines-main moderation-page">
        <header className="medicines-header">
          <div><p className="moderation-eyebrow">ADMINISTRATION</p><h1>Abuse prevention &amp; moderation</h1>
            <p>Investigate reports, act on accounts, and review deterministic trust signals.</p></div>
        </header>
        <div className="moderation-tabs">
          <button type="button" aria-pressed={mode === 'reports'} onClick={() => { setPage(1); setMode('reports'); setError('') }}>Reports</button>
          <button type="button" aria-pressed={mode === 'events'} onClick={() => { setPage(1); setMode('events'); setError('') }}>Trust events</button>
          <button type="button" aria-pressed={mode === 'users'} onClick={() => { setPage(1); setMode('users'); setError('') }}>Accounts</button>
          <button type="button" disabled={loading} onClick={() => setRefresh((value) => value + 1)}>Refresh</button>
        </div>
        {mode === 'reports' ? (
          <label className="moderation-filter">Report status
            <select value={status} onChange={(event) => { setPage(1); setStatus(event.target.value) }}>
              {reportStatuses.map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>
        ) : mode === 'events' ? (
          <label className="moderation-filter">Event severity
            <select value={severity} onChange={(event) => { setPage(1); setSeverity(event.target.value) }}>
              {severities.map((value) => <option key={value} value={value}>{value || 'All'}</option>)}
            </select>
          </label>
        ) : (
          <form className="moderation-filter" onSubmit={searchAccounts}>
            <label htmlFor="account-search">Search accounts by name, email, or ID</label>
            <input id="account-search" value={accountSearch} maxLength={120}
              onChange={(event) => setAccountSearch(event.target.value)} />
            <button type="submit">Search</button>
          </form>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        {loadError && <p className="error" role="alert">Unable to load moderation records: {loadError} Refresh to try again.</p>}
        {loading ? <p role="status">Loading moderation records...</p> : !loadError && data && mode === 'reports' ? <>
          <p>{data.total} {status.toLowerCase()} report(s)</p>
          {data.reports.length === 0 ? <section className="moderation-panel"><h2>{data.total ? 'No reports on this page' : 'No reports in this queue'}</h2></section> :
            data.reports.map((report) => (
              <article className="moderation-panel" key={report._id}>
                <header className="moderation-heading">
                  <div><h2>{report.targetType} report · {report.category}</h2>
                    <p>Target: {report.target.label} · {report.target.status || 'Unavailable'}</p>
                    <p>Reported by {report.reporter.displayName} · {new Date(report.createdAt).toLocaleString()}</p></div>
                  <span className={`moderation-state ${report.status.toLowerCase()}`}>{report.status}</span>
                </header>
                <p className="moderation-report-text">{report.description}</p>
                {report.investigationNote && <p>Investigation note: {report.investigationNote}</p>}
                {report.resolutionReason && <p>Outcome: {report.resolutionReason}</p>}
                {report.targetType === 'Review' && <p>
                  <Link to="/admin/trust-reviews?status=Published">Open review moderation queue</Link>
                </p>}
                {report.status === 'Open' || report.status === 'InReview' ? (
                  <>
                    <label className="moderation-reason">Investigation / resolution reason (10-1000 characters)
                      <textarea rows="3" maxLength={1000} value={reasons[report._id] || ''}
                        onChange={(event) => setReasons((current) => ({ ...current, [report._id]: event.target.value }))} />
                    </label>
                    <div className="donation-actions">
                      <button type="button" disabled={Boolean(busy)} onClick={() => reportAction(report, 'Investigate')}>Investigate</button>
                      <button type="button" disabled={Boolean(busy)} onClick={() => reportAction(report, 'Resolve')}>Resolve</button>
                      <button type="button" disabled={Boolean(busy)} onClick={() => reportAction(report, 'Dismiss')}>Dismiss</button>
                    </div>
                    {report.subjectUser && <section className="moderation-user">
                      <h3>{report.subjectUser.displayName}</h3>
                      <p>Account: {report.subjectUser.status} · Moderation: {report.subjectUser.moderationStatus}
                        {report.subjectUser.moderationReason && ` · ${report.subjectUser.moderationReason}`}</p>
                      <div className="donation-actions">{userActions(report.subjectUser, user).map((action) => (
                        <button key={action} type="button" className={action === 'Suspend' || action === 'Deactivate' ? 'moderation-danger' : undefined} disabled={Boolean(busy)}
                          onClick={() => userAction(report.subjectUser, report._id, action)}>{action} account</button>
                      ))}</div>
                    </section>}
                  </>
                ) : null}
                <details><summary>Audit history ({report.history.length})</summary>
                  <ol>{report.history.map((item, index) => (
                    <li key={`${item.action}-${item.createdAt}-${index}`}>
                      {item.action} · {new Date(item.createdAt).toLocaleString()} — {item.reason || 'Submitted'}
                    </li>
                  ))}</ol>
                </details>
              </article>
            ))}
          {(data.total > data.pageSize || data.page > 1) && <div className="donation-actions moderation-pagination" aria-label="Report pages">
            <button type="button" disabled={data.page === 1 || Boolean(busy)} onClick={() => setPage((value) => value - 1)}>Previous</button>
            <span>Page {data.page}</span>
            <button type="button" disabled={data.page * data.pageSize >= data.total || Boolean(busy)}
              onClick={() => setPage((value) => value + 1)}>Next</button>
          </div>}
        </> : !loadError && data && mode === 'events' ? <>
          <p>{data.total} trust event(s)</p>
          {data.events.length === 0 ? <section className="moderation-panel"><h2>{data.total ? 'No trust events on this page' : 'No trust events to show'}</h2></section> :
            data.events.map((event) => (
              <article className={`moderation-panel moderation-event ${event.severity.toLowerCase()}`} key={event._id}>
                <header className="moderation-heading">
                  <div><h2>{event.eventType}</h2><p>{new Date(event.createdAt).toLocaleString()}</p></div>
                  <span className={`moderation-severity ${event.severity.toLowerCase()}`}>{event.severity}</span>
                </header>
                <p>{event.summary}</p>
                {event.reportId && <p>Report ID: {event.reportId}</p>}
                {event.subjectUserId && <p>Subject user ID: {event.subjectUserId}</p>}
              </article>
            ))}
          {(data.total > data.pageSize || data.page > 1) && <div className="donation-actions moderation-pagination" aria-label="Trust event pages">
            <button type="button" disabled={data.page === 1} onClick={() => setPage((value) => value - 1)}>Previous</button>
            <span>Page {data.page}</span>
            <button type="button" disabled={data.page * data.pageSize >= data.total}
              onClick={() => setPage((value) => value + 1)}>Next</button>
          </div>}
        </> : !loadError && data && mode === 'users' ? <>
          <p>{data.total} matching account(s)</p>
          {data.users.length === 0 ? <section className="moderation-panel">
            <h2>{accountQuery.length < 2 ? 'Search for an account' : data.total ? 'No accounts on this page' : 'No matching accounts'}</h2>
            <p>{accountQuery.length < 2 ? 'Enter at least two characters to find accounts that need moderation.' :
              data.total ? 'Go to the previous page to see matching accounts.' : 'Try a different search.'}</p>
          </section> :
            data.users.map((account) => (
              <article className="moderation-panel" key={account._id}>
                <header className="moderation-heading">
                  <div><h2>{account.displayName}</h2>
                    <p>Account: {account.status} · Moderation: {account.moderationStatus}
                      {account.moderationReason && ` · ${account.moderationReason}`}</p>
                    <p>Account ID: {account._id}</p></div>
                </header>
                {userActions(account, user).length > 0 && <>
                  <label className="moderation-reason">Moderation reason (10-1000 characters)
                    <textarea rows="3" maxLength={1000} value={reasons[account._id] || ''}
                      onChange={(event) => setReasons((current) => ({ ...current, [account._id]: event.target.value }))} />
                  </label>
                  <div className="donation-actions">{userActions(account, user).map((action) => (
                    <button key={action} type="button" className={action === 'Suspend' || action === 'Deactivate' ? 'moderation-danger' : undefined} disabled={Boolean(busy)}
                      onClick={() => userAction(account, account._id, action)}>{action} account</button>
                  ))}</div>
                </>}
                <details><summary>Account audit history ({account.moderationHistory.length})</summary>
                  <ol>{account.moderationHistory.map((item, index) => (
                    <li key={`${item.action}-${item.createdAt}-${index}`}>
                      {item.action} · {new Date(item.createdAt).toLocaleString()} — {item.reason}
                    </li>
                  ))}</ol>
                </details>
              </article>
            ))}
          {(data.total > data.pageSize || data.page > 1) && <div className="donation-actions moderation-pagination" aria-label="Account pages">
            <button type="button" disabled={data.page === 1 || Boolean(busy)} onClick={() => setPage((value) => value - 1)}>Previous</button>
            <span>Page {data.page}</span>
            <button type="button" disabled={data.page * data.pageSize >= data.total || Boolean(busy)}
              onClick={() => setPage((value) => value + 1)}>Next</button>
          </div>}
        </> : null}
      </main>
    </div>
  )
}
