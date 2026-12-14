import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Sidebar } from '../components/Sidebar'
import { authenticatedRequest } from '../api'
import { formatExpiryDate } from '../utils/date'
import '../styles/MedicinesList.css'
import '../styles/ExpiryDashboard.css'

const remainingLabel = (days) => days < 0
  ? `Expired ${Math.abs(days)} day(s) ago`
  : days === 0 ? 'Expires today' : `${days} day(s) remaining`

export function ExpiryDashboard() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [refresh, setRefresh] = useState(0)
  const [pendingReminder, setPendingReminder] = useState('')
  const [showRead, setShowRead] = useState(false)
  const [filters, setFilters] = useState({ search: '', status: '', window: '', sort: 'expiry' })

  useEffect(() => {
    let active = true
    let running = false
    const controller = new AbortController()
    async function load() {
      if (running) return
      running = true
      try {
        const result = await authenticatedRequest('/expiry', { signal: controller.signal })
        if (active) {
          setData(result)
          setError('')
        }
      } catch (err) {
        if (active && err.name !== 'AbortError') setError(err.message)
      } finally {
        running = false
        if (active) setLoading(false)
      }
    }
    load()
    const timer = setInterval(load, 60000)
    window.addEventListener('focus', load)
    return () => {
      active = false
      controller.abort()
      clearInterval(timer)
      window.removeEventListener('focus', load)
    }
  }, [refresh])

  const medicines = useMemo(() => {
    const search = filters.search.trim().toLowerCase()
    const results = (data?.medicines || []).filter((medicine) =>
      (!filters.status || medicine.status === filters.status) &&
      (!filters.window || (medicine.daysUntilExpiry >= 0 &&
        medicine.daysUntilExpiry <= Number(filters.window))) &&
      (!search || `${medicine.name} ${medicine.genericName || ''}`.toLowerCase().includes(search))
    )
    return results.sort((a, b) => filters.sort === 'name'
      ? a.name.localeCompare(b.name)
      : (new Date(a.expiryDate) - new Date(b.expiryDate)) * (filters.sort === 'expiry-desc' ? -1 : 1))
  }, [data, filters])

  async function markRead(id) {
    setPendingReminder(id)
    try {
      const reminder = await authenticatedRequest(`/expiry/reminders/${id}/read`, { method: 'PATCH' })
      setData((current) => ({
        ...current,
        reminders: current.reminders.map((item) => item._id === id
          ? { ...item, readAt: reminder.readAt } : item),
      }))
      setError('')
    } catch (err) {
      setError(err.message)
    } finally {
      setPendingReminder('')
    }
  }

  const reminders = data?.reminders || []
  const unread = reminders.filter((reminder) => !reminder.readAt)
  const visibleReminders = showRead ? reminders : unread
  const summary = data?.summary

  return (
    <div className="dashboard-layout">
      <Sidebar />
      <main className="medicines-main expiry-dashboard">
        <header className="medicines-header">
          <div>
            <h1>Smart Expiry Management</h1>
            <p>Track expiry dates and review medicines before they expire.</p>
          </div>
          <button type="button" className="btn-add-medicine" onClick={() => setRefresh((value) => value + 1)}>
            Refresh
          </button>
        </header>

        {error && <div className="error" role="alert">{error}</div>}
        {loading && <p role="status">Loading expiry dashboard...</p>}
        {data && (
          <>
            <p className="expiry-monitor-note">
              Checked {new Date(data.checkedAt).toLocaleString()}. Background monitoring runs hourly;
              this page refreshes every minute. Dates use UTC calendar days and include the printed expiry day.
              Expiry status alone does not establish whether a medicine is safe to use.
            </p>
            <div className="expiry-summary">
              {[
                ['Safe date range', summary.safe, 'More than 30 days', 'Available'],
                ['Expiring soon', summary.expiring, 'Within 30 days, including today', 'Expiring'],
                ['Expired', summary.expired, 'Do not use or donate', 'Expired'],
              ].map(([label, count, detail, status]) => (
                <button key={status} type="button" className={`expiry-summary-card ${status.toLowerCase()}`}
                  aria-pressed={filters.status === status}
                  onClick={() => setFilters({ ...filters, status, window: '' })}>
                  <span>{label}</span><strong>{count}</strong><small>{detail}</small>
                </button>
              ))}
              <div className="expiry-summary-card">
                <span>Upcoming windows</span>
                <strong>{summary.within7Days} / {summary.within15Days} / {summary.within30Days}</strong>
                <small>Within 7 / 15 / 30 days (overlapping counts)</small>
              </div>
            </div>

            <section className="expiry-reminders" aria-labelledby="reminders-title">
              <div className="expiry-section-heading">
                <h2 id="reminders-title">Expiry reminders ({unread.length} unread)</h2>
                <label><input type="checkbox" checked={showRead}
                  onChange={(event) => setShowRead(event.target.checked)} /> Show read reminders</label>
              </div>
              <p>Reminders are saved at the 30-, 15-, and 7-day windows, plus expiry.
                If a medicine is added late, only its current, most urgent window is generated.</p>
              {visibleReminders.length === 0 ? <p>No {showRead ? '' : 'unread '}reminders.</p> : (
                <ul className="expiry-reminder-list">
                  {visibleReminders.map((reminder) => (
                    <li key={reminder._id}>
                      <div>
                        <Link to={`/medicines/${reminder.medicineId}`}>{reminder.medicineName}</Link>
                        <p>{reminder.threshold === 0 ? 'Expired - do not use or donate'
                          : `${reminder.threshold}-day expiry reminder`} | Expiry: {formatExpiryDate(reminder.expiryDate)}</p>
                        <small>Generated {new Date(reminder.createdAt).toLocaleString()}</small>
                      </div>
                      {reminder.readAt ? <span>Read</span> : (
                        <button type="button" className="btn-small edit"
                          disabled={Boolean(pendingReminder)} onClick={() => markRead(reminder._id)}>
                          {pendingReminder === reminder._id ? 'Saving...' : 'Mark read'}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-labelledby="expiry-inventory-title">
              <h2 id="expiry-inventory-title">Expiry inventory ({summary.total})</h2>
              <div className="medicines-filters">
                <input aria-label="Search medicines" className="filter-input" placeholder="Search medicines..."
                  value={filters.search} onChange={(event) => setFilters({ ...filters, search: event.target.value })} />
                <select aria-label="Expiry status" className="filter-select" value={filters.status}
                  onChange={(event) => setFilters({ ...filters, status: event.target.value })}>
                  <option value="">All statuses</option>
                  <option value="Available">Safe date range (&gt;30 days)</option>
                  <option value="Expiring">Expiring soon</option>
                  <option value="Expired">Expired</option>
                </select>
                <select aria-label="Upcoming expiry window" className="filter-select" value={filters.window}
                  onChange={(event) => setFilters({ ...filters, window: event.target.value })}>
                  <option value="">All expiry dates</option>
                  <option value="7">Within 7 days</option>
                  <option value="15">Within 15 days</option>
                  <option value="30">Within 30 days</option>
                </select>
                <select aria-label="Sort medicines" className="filter-select" value={filters.sort}
                  onChange={(event) => setFilters({ ...filters, sort: event.target.value })}>
                  <option value="expiry">Earliest expiry first</option>
                  <option value="expiry-desc">Latest expiry first</option>
                  <option value="name">Name A-Z</option>
                </select>
              </div>
              {medicines.length ? (
                <div className="medicines-table expiry-table" role="region" aria-label="Expiry inventory" tabIndex={0}>
                  <table>
                    <thead><tr><th>Medicine</th><th>Quantity</th><th>Expiry</th><th>Status</th><th>Recommendation</th></tr></thead>
                    <tbody>{medicines.map((medicine) => (
                      <tr key={medicine._id}>
                        <td><Link className="medicine-link" to={`/medicines/${medicine._id}`}>{medicine.name}</Link></td>
                        <td>{medicine.quantity}</td>
                        <td>{formatExpiryDate(medicine.expiryDate)}<small>{remainingLabel(medicine.daysUntilExpiry)}</small></td>
                        <td><span className={`status-badge ${medicine.status.toLowerCase()}`}>{medicine.status}</span></td>
                        <td>{medicine.recommendation}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              ) : (
                <div className="empty-state">
                  <h3>{summary.total ? 'No medicines match these filters' : 'No medicines yet'}</h3>
                  {summary.total ? <button type="button" className="btn-small edit"
                    onClick={() => setFilters({ search: '', status: '', window: '', sort: 'expiry' })}>Clear filters</button>
                    : <Link className="btn-add-medicine" to="/medicines/add">Add medicine</Link>}
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  )
}
