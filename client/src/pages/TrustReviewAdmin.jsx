import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Sidebar } from '../components/Sidebar'
import { authenticatedRequest } from '../api'
import { useAuth } from '../contexts/AuthContext'
import '../styles/MedicinesList.css'
import '../styles/Trust.css'

const statuses = ['Pending', 'Published', 'Rejected', 'Hidden']

export function TrustReviewAdmin() {
  const { user } = useAuth()
  const [status, setStatus] = useState(() => {
    const requested = new URLSearchParams(window.location.search).get('status')
    return statuses.includes(requested) ? requested : 'Pending'
  })
  const [queue, setQueue] = useState(null)
  const [reasons, setReasons] = useState({})
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    async function load() {
      setLoading(true)
      setError('')
      try {
        const result = await authenticatedRequest(`/trust/admin/reviews?status=${status}`, { signal: controller.signal })
        if (active) setQueue(result)
      } catch (err) {
        if (active && err.name !== 'AbortError') setError(err.message)
      } finally {
        if (active) setLoading(false)
      }
    }
    if (['ADMIN', 'SUPERADMIN'].includes(user?.role)) load()
    return () => { active = false; controller.abort() }
  }, [status, refresh, user?.role])

  async function moderate(review, action) {
    const reason = reasons[review._id]?.trim() || ''
    if (reason.length < 10) {
      setError('Enter a moderation reason with at least 10 characters.')
      return
    }
    setBusy(review._id)
    setError('')
    try {
      await authenticatedRequest(`/trust/admin/reviews/${review._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, reason, version: review.version }),
      })
      setRefresh((value) => value + 1)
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
      <main className="medicines-main trust-page">
        <header className="medicines-header">
          <div><h1>Review moderation</h1><p>Approve, reject, or hide transaction reviews. Decisions are recorded.</p></div>
        </header>
        <div className="trust-admin-filters">
          <label htmlFor="trust-review-status">Status</label>
          <select id="trust-review-status" value={status} onChange={(event) => setStatus(event.target.value)}>
            {statuses.map((value) => <option key={value}>{value}</option>)}
          </select>
          <button type="button" disabled={loading} onClick={() => setRefresh((value) => value + 1)}>Refresh</button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {loading ? <p role="status">Loading review queue...</p> : queue && (
          <>
            <p>{queue.total} {status.toLowerCase()} review(s)</p>
            {queue.reviews.length === 0 ? <div className="empty-state"><h2>No reviews to show</h2></div> :
              queue.reviews.map((review) => (
                <article className="trust-panel" key={review._id}>
                  <header className="trust-admin-review-heading">
                    <div><h2>{review.rating}/5 · {review.reviewerRole} review</h2>
                      <p>For {review.revieweeType} · Submitted {new Date(review.createdAt).toLocaleString()}</p></div>
                    <span className={`trust-state ${review.status.toLowerCase()}`}>{review.status}</span>
                  </header>
                  {review.tags.length > 0 && <p>{review.tags.join(' · ')}</p>}
                  {review.comment && <blockquote>{review.comment}</blockquote>}
                  <label className="trust-reason">
                    Moderation reason (10-1000 characters)
                    <textarea rows="3" maxLength={1000} value={reasons[review._id] || ''}
                      onChange={(event) => setReasons((current) => ({ ...current, [review._id]: event.target.value }))} />
                  </label>
                  <div className="donation-actions">
                    {review.status === 'Pending' && <>
                      <button type="button" disabled={Boolean(busy)} onClick={() => moderate(review, 'Publish')}>Publish</button>
                      <button type="button" disabled={Boolean(busy)} onClick={() => moderate(review, 'Reject')}>Reject</button>
                    </>}
                    {review.status === 'Published' && <button type="button" disabled={Boolean(busy)}
                      onClick={() => moderate(review, 'Hide')}>Hide</button>}
                    {review.status === 'Hidden' && <button type="button" disabled={Boolean(busy)}
                      onClick={() => moderate(review, 'Restore')}>Restore</button>}
                  </div>
                  <details><summary>Moderation history ({review.history.length})</summary>
                    <ol>{review.history.map((item, index) => (
                      <li key={`${item.action}-${item.createdAt}-${index}`}>
                        {item.action} · {new Date(item.createdAt).toLocaleString()} — {item.reason || 'Submitted'}
                      </li>
                    ))}</ol>
                  </details>
                </article>
              ))}
          </>
        )}
      </main>
    </div>
  )
}
