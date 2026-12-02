import { useEffect, useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { Sidebar } from '../components/Sidebar'
import '../styles/Dashboard.css'

export function DashboardPage() {
  const { user } = useAuth()
  const [stats, setStats] = useState(null)
  const [activities, setActivities] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    async function loadDashboardData() {
      try {
        setLoading(true)
        const token = localStorage.getItem('accessToken')

        const [statsRes, activitiesRes] = await Promise.all([
          fetch('/api/medicines/stats', {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch('/api/medicines/activities', {
            headers: { Authorization: `Bearer ${token}` },
          }),
        ])

        if (statsRes.ok) {
          const statsData = await statsRes.json()
          setStats(statsData)
        }

        if (activitiesRes.ok) {
          const activitiesData = await activitiesRes.json()
          setActivities(activitiesData)
        }
      } catch (err) {
        setError(err.message)
      } finally {
        setLoading(false)
      }
    }

    loadDashboardData()
  }, [])

  return (
    <div className="dashboard-layout">
      <Sidebar />

      <main className="dashboard-main">
        <div className="dashboard-header">
          <div>
            <h1>Welcome, {user?.firstName || 'User'}</h1>
            <p className="dashboard-subtitle">Here's your medicine inventory overview</p>
          </div>
        </div>

        {loading ? (
          <div className="loading-spinner">Loading dashboard...</div>
        ) : error ? (
          <div className="error-message">{error}</div>
        ) : (
          <>
            <div className="stats-grid">
              <div className="stat-card">
                <div className="stat-icon total">📦</div>
                <div className="stat-content">
                  <div className="stat-value">{stats?.total || 0}</div>
                  <div className="stat-label">Total Medicines</div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon available">✅</div>
                <div className="stat-content">
                  <div className="stat-value">{stats?.available || 0}</div>
                  <div className="stat-label">Available</div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon expiring">⚠️</div>
                <div className="stat-content">
                  <div className="stat-value">{stats?.expiring || 0}</div>
                  <div className="stat-label">Expiring Soon</div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon expired">❌</div>
                <div className="stat-content">
                  <div className="stat-value">{stats?.expired || 0}</div>
                  <div className="stat-label">Expired</div>
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-icon donation">❤️</div>
                <div className="stat-content">
                  <div className="stat-value">{stats?.availableForDonation || 0}</div>
                  <div className="stat-label">For Donation</div>
                </div>
              </div>
            </div>

            <div className="dashboard-content">
              <div className="content-section">
                <h2>Recent Activities</h2>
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
                    <p>No recent activities yet.</p>
                    <p className="empty-subtext">Add your first medicine to get started!</p>
                  </div>
                )}
              </div>

              <div className="content-section quick-actions">
                <h2>Quick Actions</h2>
                <a href="/medicines/add" className="action-button primary">
                  <span>➕</span> Add Medicine
                </a>
                <a href="/medicines" className="action-button secondary">
                  <span>📋</span> View Inventory
                </a>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  )
}
