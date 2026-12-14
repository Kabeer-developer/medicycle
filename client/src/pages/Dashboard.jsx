import { useEffect, useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { Sidebar } from '../components/Sidebar'
import { Link } from 'react-router-dom'
import { ArrowDownLeft, ArrowRight, Bell, CalendarClock, CircleCheck, CircleX, HandHeart, Package, Plus, ScanLine } from 'lucide-react'
import { authenticatedRequest } from '../api'
import { Button } from '../components/Button'
import '../styles/Dashboard.css'

const overviewRequests = [
  ['requests', '/requests?scope=incoming&status=Pending&page=1'],
  ['handovers', '/handovers?scope=outgoing&page=1'],
  ['notifications', '/notifications/unread-count'],
]

export function Dashboard() {
  const { user } = useAuth()
  const [stats, setStats] = useState(null)
  const [activities, setActivities] = useState([])
  const [expiry, setExpiry] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [overview, setOverview] = useState({})
  const [overviewRefresh, setOverviewRefresh] = useState(0)

  useEffect(() => {
    async function loadDashboardData() {
      try {
        setLoading(true)
        const [statsData, activitiesData, expiryData] = await Promise.all([
          authenticatedRequest('/medicines/stats'),
          authenticatedRequest('/medicines/activities'),
          authenticatedRequest('/expiry'),
        ])

        setStats(statsData)
        setActivities(activitiesData)
        setExpiry(expiryData)
      } catch (err) {
        setError(err.message)
      } finally {
        setLoading(false)
      }
    }

    loadDashboardData()
  }, [])

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    overviewRequests.forEach(([key, path]) => {
      setOverview((current) => ({ ...current, [key]: { loading: true } }))
      authenticatedRequest(path, { signal: controller.signal }).then(
        (data) => { if (active) setOverview((current) => ({ ...current, [key]: { data } })) },
        (err) => {
          if (active && err.name !== 'AbortError') {
            setOverview((current) => ({ ...current, [key]: { error: err.message || 'Request failed. Please try again.' } }))
          }
        },
      )
    })
    return () => { active = false; controller.abort() }
  }, [overviewRefresh])

  function overviewContent(key, render) {
    const state = overview[key]
    if (!state || state.loading) return <p role="status">Loading...</p>
    if (state.error) return <p role="alert">Unable to load: {state.error}</p>
    return render(state.data)
  }

  return (
    <div className="dashboard-layout">
      <Sidebar />

      <main className="dashboard-main">
        <div className="dashboard-header">
          <div>
            <p className="dashboard-eyebrow">YOUR CARE OVERVIEW</p>
            <h1>Welcome back, {user?.firstName || 'there'}.</h1>
            <p className="dashboard-subtitle">A little care goes a long way.</p>
          </div>
          <Link to="/medicines/add" className="dashboard-add"><Plus size={18} aria-hidden="true" /> Add medicine</Link>
        </div>

        {loading ? (
          <div className="loading-spinner" role="status">Loading dashboard...</div>
        ) : error ? (
          <div className="error-message" role="alert">{error}</div>
        ) : (
          <>
            <div className="stats-grid">
              <div className="stat-card">
                <div className="stat-icon total"><Package size={21} aria-hidden="true" /></div>
                <div className="stat-content">
                  <div className="stat-value">{stats?.total || 0}</div>
                  <div className="stat-label">Total Medicines</div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon available"><CircleCheck size={21} aria-hidden="true" /></div>
                <div className="stat-content">
                  <div className="stat-value">{stats?.available || 0}</div>
                  <div className="stat-label">Available</div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon expiring"><CalendarClock size={21} aria-hidden="true" /></div>
                <div className="stat-content">
                  <div className="stat-value">{stats?.expiring || 0}</div>
                  <div className="stat-label">Expiring Soon</div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon expired"><CircleX size={21} aria-hidden="true" /></div>
                <div className="stat-content">
                  <div className="stat-value">{stats?.expired || 0}</div>
                  <div className="stat-label">Expired</div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon donation"><HandHeart size={21} aria-hidden="true" /></div>
                <div className="stat-content">
                  <div className="stat-value">{stats?.availableForDonation || 0}</div>
                  <div className="stat-label">For Donation</div>
                </div>
              </div>
            </div>

            <section className="expiry-overview">
              <div className="expiry-overview-icon"><Bell size={20} aria-hidden="true" /></div>
              <div className="expiry-overview-copy">
                <h2>Keep an eye on expiry</h2>
                <p>{expiry?.reminders.filter((reminder) => !reminder.readAt).length || 0} unread reminders
                  <span aria-hidden="true"> · </span>{expiry?.summary.within7Days || 0} expiring within 7 days
                  <span aria-hidden="true"> · </span>{expiry?.summary.expired || 0} expired</p>
                <p className="expiry-safety">Expired medicines must not be used or donated.</p>
              </div>
              <Link to="/expiry" className="expiry-overview-link">Review expiry <ArrowRight size={17} aria-hidden="true" /></Link>
            </section>
          </>
        )}

        <section className="mc-card dashboard-overview" aria-labelledby="dashboard-overview-title">
          <div className="section-heading">
            <div><p className="dashboard-eyebrow">YOUR DONATIONS</p><h2 id="dashboard-overview-title">Activity at a glance</h2></div>
            <Button onClick={() => setOverviewRefresh((value) => value + 1)}
              disabled={overviewRequests.some(([key]) => !overview[key] || overview[key].loading)}>Refresh</Button>
          </div>
          <div className="dashboard-overview-grid">
            <div>
              <h3>Requests awaiting your response</h3>
              {overviewContent('requests', (data) => <p><strong>{data.total}</strong> pending</p>)}
              <Link to="/requests?scope=incoming">View received requests <ArrowRight size={15} aria-hidden="true" /></Link>
            </div>
            <div>
              <h3>Recent donation handovers</h3>
              {overviewContent('handovers', (data) => data.handovers.length ? (
                <ul>{data.handovers.slice(0, 3).map((handover) => (
                  <li key={handover._id}>{handover.medicine.name} <span>{handover.status}</span></li>
                ))}</ul>
              ) : <p>No handovers yet.</p>)}
              <Link to="/handovers?scope=outgoing">View donation handovers <ArrowRight size={15} aria-hidden="true" /></Link>
            </div>
            <div>
              <h3>Notifications</h3>
              {overviewContent('notifications', (data) => <p><strong>{data.unread}</strong> unread</p>)}
              <Link to="/notifications">View notifications <ArrowRight size={15} aria-hidden="true" /></Link>
            </div>
          </div>
        </section>

        {!loading && !error && (
          <div className="dashboard-content">
              <div className="content-section">
                <div className="section-heading"><div><p className="dashboard-eyebrow">YOUR INVENTORY</p><h2>Recent activity</h2></div><Link to="/medicines">View all <ArrowRight size={15} aria-hidden="true" /></Link></div>
                {activities.length > 0 ? (
                  <div className="activities-list">
                    {activities.map((activity) => (
                      <div key={activity._id} className="activity-item">
                        <div className="activity-info">
                          <div className="activity-name">{activity.name}</div>
                          <div className="activity-detail">
                            Quantity: {activity.quantity} • Status: {activity.status}
          </div>
                          <div className="activity-date">
                            {new Date(activity.createdAt).toLocaleDateString()}
                          </div>
                        </div>
                        <div className={`activity-status ${activity.status.toLowerCase()}`}>
                          {activity.status}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="empty-state">
                    <p>No medicines added yet.</p>
                    <p className="empty-subtext">Your recent activity will appear here.</p>
                  </div>
                )}
              </div>

              <div className="content-section quick-actions">
                <p className="dashboard-eyebrow">GET STARTED</p>
                <h2>Quick actions</h2>
                <Link to="/medicines/add" className="action-button primary"><Plus size={17} aria-hidden="true" /> Add medicine</Link>
                <Link to="/scanner" className="action-button secondary"><ScanLine size={17} aria-hidden="true" /> Scan medicine</Link>
                <Link to="/medicines" className="action-button secondary"><Package size={17} aria-hidden="true" /> View inventory</Link>
                <Link to="/expiry" className="action-button secondary"><CalendarClock size={17} aria-hidden="true" /> Expiry &amp; reminders</Link>
                <Link to="/insights" className="action-button secondary">
                  <ArrowDownLeft size={17} aria-hidden="true" /> AI inventory insights
                </Link>
                <Link to="/donations" className="action-button secondary">
                  <HandHeart size={17} aria-hidden="true" /> Donation marketplace
                </Link>
              </div>
            </div>
        )}
      </main>
    </div>
  )
}
