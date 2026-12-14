import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Sidebar } from '../components/Sidebar'
import { authenticatedRequest } from '../api'
import '../styles/MedicinesList.css'
import '../styles/DonationMarketplace.css'
import '../styles/Notifications.css'

const categories = [
  ['expiry', 'Expiry'],
  ['donation', 'Donations'],
  ['request', 'Requests'],
  ['reservation', 'Reservations'],
  ['handover', 'Handovers'],
  ['recall', 'Recalls'],
  ['organization', 'Organizations'],
  ['account', 'Account'],
]

export function Notifications() {
  const [data, setData] = useState(null)
  const [preferences, setPreferences] = useState(null)
  const [category, setCategory] = useState('')
  const [read, setRead] = useState('all')
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [preferencesLoading, setPreferencesLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [preferencesError, setPreferencesError] = useState('')
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    async function load() {
      setLoading(true)
      setError('')
      setLoadError('')
      const filters = new URLSearchParams({ page: String(page), read })
      if (category) filters.set('category', category)
      try {
        const result = await authenticatedRequest(`/notifications?${filters}`, { signal: controller.signal })
        if (active) setData(result)
      } catch (err) {
        if (active && err.name !== 'AbortError') setLoadError(err.message)
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => { active = false; controller.abort() }
  }, [category, page, read, refresh])

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    async function loadPreferences() {
      setPreferencesLoading(true)
      setPreferencesError('')
      try {
        const result = await authenticatedRequest('/notifications/preferences', { signal: controller.signal })
        if (active) setPreferences(result)
      } catch (err) {
        if (active && err.name !== 'AbortError') setPreferencesError(err.message)
      } finally {
        if (active) setPreferencesLoading(false)
      }
    }
    loadPreferences()
    return () => { active = false; controller.abort() }
  }, [refresh])

  function updateFilter(setter, value) {
    setter(value)
    setPage(1)
  }

  async function markRead(notification) {
    setBusy(notification._id)
    setError('')
    try {
      await authenticatedRequest(`/notifications/${notification._id}/read`, { method: 'PATCH' })
      window.dispatchEvent(new Event('notification-updated'))
      setRefresh((value) => value + 1)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  async function markAllRead() {
    setBusy('all')
    setError('')
    try {
      await authenticatedRequest('/notifications/read-all', { method: 'PATCH' })
      window.dispatchEvent(new Event('notification-updated'))
      setRefresh((value) => value + 1)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  async function updatePreference(key, enabled) {
    if (!preferences) return
    setBusy(`preference:${key}`)
    setError('')
    try {
      const result = await authenticatedRequest('/notifications/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...preferences.preferences, [key]: enabled }),
      })
      setPreferences(result)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="dashboard-layout">
      <Sidebar />
      <main className="medicines-main donation-page notification-page">
        <header className="medicines-header">
          <div>
            <p className="notification-eyebrow">YOUR UPDATES</p>
            <h1>Notifications</h1>
            <p>Expiry, donation, request, reservation, handover, and recall updates.</p>
          </div>
          <button type="button" className="btn-add-medicine" disabled={loading || Boolean(busy)}
            onClick={() => setRefresh((value) => value + 1)}>Refresh</button>
        </header>

        <section className="notification-preferences" aria-labelledby="notification-preferences-title">
          <div className="notification-section-heading">
            <h2 id="notification-preferences-title">In-app preferences</h2>
            <p>Choose which categories appear in your notification center.</p>
          </div>
          {preferences ? (
            <div className="notification-preference-list">
              {categories.map(([key, label]) => (
                <label key={key}>
                  <input type="checkbox" checked={preferences.preferences[key]}
                    disabled={Boolean(busy) || preferencesLoading || Boolean(preferencesError)}
                    onChange={(event) => updatePreference(key, event.target.checked)} />
                  {label}
                </label>
              ))}
            </div>
          ) : !preferencesError && <p role="status">Loading notification preferences...</p>}
          {preferences && preferencesLoading && <p role="status">Refreshing notification preferences...</p>}
          {preferencesError && <p className="notification-preferences-error" role="alert">
            Unable to load notification preferences: {preferencesError}
            {preferences && ' Previously loaded preferences are shown; refresh to try again.'}
          </p>}
          <p className="notification-email-note">
            Email delivery is unavailable because no email service is configured. Notifications are in-app only.
          </p>
        </section>

        <div className="notification-toolbar">
          <label>
            Category
            <select value={category} onChange={(event) => updateFilter(setCategory, event.target.value)}>
              <option value="">All categories</option>
              {categories.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <label>
            Read state
            <select value={read} onChange={(event) => updateFilter(setRead, event.target.value)}>
              <option value="all">All</option>
              <option value="unread">Unread</option>
              <option value="read">Read</option>
            </select>
          </label>
          <button type="button" disabled={loading || Boolean(loadError) || !data?.unread || Boolean(busy)}
            onClick={markAllRead}>{busy === 'all' ? 'Marking...' : 'Mark all read'}</button>
        </div>

        {error && <p className="error" role="alert">{error}</p>}
        {loadError && <p className="error" role="alert">Unable to load notifications: {loadError} Refresh to try again.</p>}
        {loading ? <p role="status">Loading notifications...</p> : !loadError && data && <>
          <p className="notification-count">{data.unread} unread | {data.total} matching notification(s)</p>
          {data.notifications.length === 0 ? (
            <div className="empty-state">
              <h2>{category || read !== 'all' ? 'No matching notifications' : 'No notifications'}</h2>
              <p>{category || read !== 'all' ? 'Try clearing your filters to see other updates.'
                : 'New updates will appear here when activity is recorded.'}</p>
              {(category || read !== 'all') && <button type="button" className="notification-clear"
                onClick={() => { setCategory(''); setRead('all'); setPage(1) }}>Clear filters</button>}
            </div>
          ) : data.notifications.map((item) => (
            <article className={`notification-card${item.readAt ? ' is-read' : ''}`} key={item._id}>
              <div className="notification-card-heading">
                <div>
                  <span className="notification-category">{categories.find(([key]) => key === item.category)?.[1] || item.category}</span>
                  <h2>{item.title}</h2>
                </div>
                <span className={`notification-state${item.readAt ? '' : ' unread'}`}>
                  {item.readAt ? 'Read' : 'Unread'}
                </span>
              </div>
              <p>{item.message}</p>
              <p className="notification-date">Recorded {new Date(item.createdAt).toLocaleString()}</p>
              <div className="donation-actions">
                {item.targetPath.startsWith('/') && <Link to={item.targetPath}>View details</Link>}
                {!item.readAt && <button type="button" disabled={Boolean(busy)}
                  onClick={() => markRead(item)}>{busy === item._id ? 'Saving...' : 'Mark read'}</button>}
              </div>
            </article>
          ))}
          <div className="donation-actions notification-pagination">
            <button type="button" disabled={page === 1 || Boolean(busy)}
              onClick={() => setPage((value) => value - 1)}>Previous</button>
            <span>Page {page}</span>
            <button type="button" disabled={page * data.pageSize >= data.total || Boolean(busy)}
              onClick={() => setPage((value) => value + 1)}>Next</button>
          </div>
        </>}
      </main>
    </div>
  )
}
