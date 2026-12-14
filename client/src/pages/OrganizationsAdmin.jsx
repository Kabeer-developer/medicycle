import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Sidebar } from '../components/Sidebar'
import { authenticatedRequest } from '../api'
import { useAuth } from '../contexts/AuthContext'
import '../styles/MedicinesList.css'
import '../styles/DonationMarketplace.css'
import '../styles/Organization.css'

export function OrganizationsAdmin() {
  const { user } = useAuth()
  const [result, setResult] = useState(null)
  const [page, setPage] = useState(1)
  const [verificationStatus, setVerificationStatus] = useState('Pending')
  const [status, setStatus] = useState('')
  const [reasons, setReasons] = useState({})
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
      const filters = new URLSearchParams({ page: String(page) })
      if (verificationStatus) filters.set('verificationStatus', verificationStatus)
      if (status) filters.set('status', status)
      try {
        const data = await authenticatedRequest(`/organizations/admin?${filters}`, { signal: controller.signal })
        if (active) setResult(data)
      } catch (err) {
        if (active && err.name !== 'AbortError') setLoadError(err.message)
      } finally {
        if (active) setLoading(false)
      }
    }
    if (['ADMIN', 'SUPERADMIN'].includes(user?.role)) load()
    return () => { active = false; controller.abort() }
  }, [verificationStatus, status, page, refresh, user?.role])

  async function act(organization, action, nextStatus) {
    const reason = reasons[organization._id]?.trim() || ''
    if (reason.length < 10) {
      setError('Enter a review or suspension reason with at least 10 characters.')
      return
    }
    setBusy(`${organization._id}:${action}`)
    setError('')
    try {
      const path = action === 'verification'
        ? `/organizations/admin/${organization._id}/verification`
        : `/organizations/admin/${organization._id}/suspension`
      await authenticatedRequest(path, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action === 'verification'
          ? { decision: nextStatus, reason }
          : { status: nextStatus, reason }),
      })
      setRefresh((value) => value + 1)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  async function downloadDocument(organization, document) {
    const key = `${organization._id}:${document._id}`
    setBusy(`download:${key}`)
    setError('')
    try {
      const response = await fetch(
        `${import.meta.env.VITE_API_URL || '/api'}/organizations/admin/${organization._id}/documents/${document._id}`,
        { headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } }
      )
      if (!response.ok) {
        const result = await response.json()
        throw new Error(result.error || 'Unable to download verification document.')
      }
      const objectUrl = URL.createObjectURL(await response.blob())
      const anchor = window.document.createElement('a')
      anchor.href = objectUrl
      anchor.download = document.fileName
      anchor.click()
      URL.revokeObjectURL(objectUrl)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  if (!['ADMIN', 'SUPERADMIN'].includes(user?.role)) return <Navigate to="/unauthorized" replace />

  return (
    <div className="dashboard-layout">
      <Sidebar />
      <main className="medicines-main donation-page workflow-page organization-page">
        <header className="medicines-header">
          <div><p className="workflow-eyebrow">ADMINISTRATION</p><h1>Organization review queue</h1>
            <p>Review submitted documents, verify organizations, and manage suspension.</p></div>
        </header>
        <p className="donation-notice">Verification is limited to the organization records submitted for review. Do not treat it as medicine safety or legal eligibility certification.</p>
        <div className="organization-filters">
          <label>Verification
            <select value={verificationStatus} onChange={(event) => { setVerificationStatus(event.target.value); setPage(1) }}>
              <option value="">All</option>
              {['Pending', 'Verified', 'Rejected'].map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>
          <label>Account status
            <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}>
              <option value="">All</option>
              {['Active', 'Suspended'].map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>
          <button type="button" disabled={loading} onClick={() => setRefresh((value) => value + 1)}>Refresh</button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {loadError && <p className="error" role="alert">Unable to load the review queue: {loadError}. Refresh to try again.</p>}
        {loading ? <p role="status">Loading organizations...</p> : !loadError && result && <>
          {result.organizations.length === 0 ? (
            <div className="empty-state"><h2>{result.total ? 'No organizations on this page' : 'No organizations match'}</h2><p>Change the filters or check again later.</p></div>
          ) : result.organizations.map((organization) => (
          <article className="organization-panel organization-admin-card" key={organization._id}>
            <header className="organization-section-heading">
              <div><h2>{organization.name}</h2><p>{organization.type} · Registration {organization.registrationNumber}</p></div>
              <div className="organization-status-row">
                <span className={`organization-state ${organization.verificationStatus.toLowerCase()}`}>
                  {organization.verificationStatus}
                </span>
                <span className={`organization-state ${organization.status.toLowerCase()}`}>{organization.status}</span>
              </div>
            </header>
            <p>{organization.description || 'No description provided.'}</p>
            <p>{organization.address.city}, {organization.address.region} {organization.address.postalCode}, {organization.address.country}</p>
            <p>{organization.contactEmail}{organization.contactPhone ? ` · ${organization.contactPhone}` : ''}</p>
            <p>Submitted {new Date(organization.createdAt).toLocaleString()} · {organization.inventoryMedicineIds.length} inventory item(s)</p>
            <h3>Verification documents ({organization.verificationDocuments.length})</h3>
            {organization.verificationDocuments.length ? (
              <ul className="organization-document-list">
                {organization.verificationDocuments.map((document) => (
                  <li key={document._id}>
                    <span>{document.fileName} · {(document.size / 1024).toFixed(0)} KB</span>
                    <button className="btn-small edit" type="button" disabled={Boolean(busy)}
                      onClick={() => downloadDocument(organization, document)}>
                      {busy === `download:${organization._id}:${document._id}` ? 'Downloading...' : 'Review document'}
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p>No documents submitted; verification cannot be approved.</p>}
            <label className="organization-admin-reason">
              Review / suspension reason
              <textarea rows="2" maxLength="1000" minLength="10" value={reasons[organization._id] || ''}
                onChange={(event) => setReasons((current) => ({ ...current, [organization._id]: event.target.value }))} />
            </label>
            <div className="donation-actions">
              {organization.verificationStatus === 'Pending' && organization.status === 'Active' && <>
                <button type="button" disabled={Boolean(busy) || !organization.verificationDocuments.length}
                  onClick={() => act(organization, 'verification', 'Verified')}>
                  {busy === `${organization._id}:verification` ? 'Saving...' : 'Verify organization'}
                </button>
                <button type="button" className="workflow-danger" disabled={Boolean(busy)}
                  onClick={() => act(organization, 'verification', 'Rejected')}>Reject application</button>
              </>}
              <button type="button" className={organization.status === 'Active' ? 'workflow-danger' : undefined} disabled={Boolean(busy)}
                onClick={() => act(organization, 'suspension', organization.status === 'Active' ? 'Suspended' : 'Active')}>
                {organization.status === 'Active' ? 'Suspend organization' : 'Reactivate organization'}
              </button>
            </div>
            {organization.history.length > 0 && <details>
              <summary>Review history ({organization.history.length})</summary>
              <ol className="organization-history">
                {organization.history.map((event, index) => (
                  <li key={`${event.action}-${event.createdAt}-${index}`}>
                    {event.action} · {new Date(event.createdAt).toLocaleString()}
                    {event.reason && ` — ${event.reason}`}
                  </li>
                ))}
              </ol>
            </details>}
          </article>
          ))}
          <div className="donation-actions workflow-pagination" aria-label="Organization review pages">
            <button type="button" disabled={page === 1 || Boolean(busy)} onClick={() => setPage((value) => value - 1)}>Previous</button>
            <span>Page {page}</span>
            <button type="button" disabled={page * result.pageSize >= result.total || Boolean(busy)}
              onClick={() => setPage((value) => value + 1)}>Next</button>
          </div>
        </>}
      </main>
    </div>
  )
}
