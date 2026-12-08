import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { authenticatedRequest } from '../api'
import '../styles/Sidebar.css'

export function Sidebar() {
  const location = useLocation()
  const { logout, user } = useAuth()
  const navigate = useNavigate()
  const [notificationCount, setNotificationCount] = useState(null)
  const [notificationError, setNotificationError] = useState('')
  useEffect(() => {
    let active = true
    let controller
    async function load() {
      controller?.abort()
      controller = new AbortController()
      try {
        const result = await authenticatedRequest('/notifications/unread-count', { signal: controller.signal })
        if (active) { setNotificationCount(result.unread); setNotificationError('') }
      } catch (error) {
        if (active && error.name !== 'AbortError') setNotificationError('Notification count unavailable')
      }
    }
    load()
    const timer = setInterval(load, 60000)
    window.addEventListener('focus', load)
    window.addEventListener('notification-updated', load)
    window.addEventListener('request-updated', load)
    window.addEventListener('reservation-updated', load)
    window.addEventListener('request-notification-read', load)
    window.addEventListener('recall-alert-read', load)
    return () => {
      active = false
      controller?.abort()
      clearInterval(timer)
      window.removeEventListener('focus', load)
      window.removeEventListener('notification-updated', load)
      window.removeEventListener('request-notification-read', load)
      window.removeEventListener('request-updated', load)
      window.removeEventListener('reservation-updated', load)
      window.removeEventListener('recall-alert-read', load)
    }
  }, [])

  async function handleLogout() {
    await logout()
    navigate('/login')
  }

  const isActive = (path) => location.pathname === path

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <Link to="/dashboard" className="sidebar-logo">
          <span className="sidebar-logo-mark">M</span>
          MediCycle
        </Link>
      </div>

      <nav className="sidebar-nav">
        {['ADMIN', 'SUPERADMIN'].includes(user?.role) && (
          <>
            <Link to="/admin" className={`nav-item ${isActive('/admin') ? 'active' : ''}`}>
              <span className="nav-icon">⌂</span><span className="nav-label">Admin Dashboard</span>
            </Link>
            <Link to="/safety/reviews" className={`nav-item ${isActive('/safety/reviews') ? 'active' : ''}`}>
              <span className="nav-icon">!</span>
              <span className="nav-label">Safety Reviews</span>
            </Link>
            <Link to="/admin/organizations" className={`nav-item ${isActive('/admin/organizations') ? 'active' : ''}`}>
              <span className="nav-icon">✓</span>
              <span className="nav-label">Organization Reviews</span>
            </Link>
            <Link to="/admin/trust-reviews" className={`nav-item ${isActive('/admin/trust-reviews') ? 'active' : ''}`}>
              <span className="nav-icon">★</span>
              <span className="nav-label">Trust Reviews</span>
            </Link>
            <Link to="/admin/moderation" className={`nav-item ${isActive('/admin/moderation') ? 'active' : ''}`}>
              <span className="nav-icon">!</span>
              <span className="nav-label">Abuse Moderation</span>
            </Link>
          </>
        )}
        <div className="nav-section">
          <h3 className="nav-title">Main</h3>
          <Link
            to="/dashboard"
            className={`nav-item ${isActive('/dashboard') ? 'active' : ''}`}
          >
            <span className="nav-icon">📊</span>
            <span className="nav-label">Dashboard</span>
          </Link>
          <Link to="/notifications" title={notificationError || 'In-app notifications'}
            className={`nav-item ${isActive('/notifications') ? 'active' : ''}`}>
            <span className="nav-icon">🔔</span>
            <span className="nav-label">{notificationError
              ? 'Notifications (unavailable)'
              : `Notifications${notificationCount === null ? '' : ` (${notificationCount})`}`}</span>
          </Link>
          <Link to="/impact" className={`nav-item ${isActive('/impact') ? 'active' : ''}`}>
            <span className="nav-icon">↗</span><span className="nav-label">Impact &amp; Analytics</span>
          </Link>
        </div>

        <div className="nav-section">
          <h3 className="nav-title">Inventory</h3>
          <Link
            to="/medicines"
            className={`nav-item ${isActive('/medicines') ? 'active' : ''}`}
          >
            <span className="nav-icon">💊</span>
            <span className="nav-label">My Medicines</span>
          </Link>
          <Link
            to="/expiry"
            className={`nav-item ${isActive('/expiry') ? 'active' : ''}`}
          >
            <span className="nav-icon">!</span>
            <span className="nav-label">Expiry Management</span>
          </Link>
          <Link
            to="/insights"
            className={`nav-item ${isActive('/insights') ? 'active' : ''}`}
          >
            <span className="nav-icon">AI</span>
            <span className="nav-label">Inventory Insights</span>
          </Link>
          <Link
            to="/donations"
            className={`nav-item ${location.pathname.startsWith('/donations') ? 'active' : ''}`}
          >
            <span className="nav-icon">+</span>
            <span className="nav-label">Donations</span>
          </Link>
          <Link to="/matches" className={`nav-item ${isActive('/matches') ? 'active' : ''}`}>
            <span className="nav-icon">AI</span><span className="nav-label">Donation Matching</span>
          </Link>
          <Link to="/requests" className={`nav-item ${isActive('/requests') ? 'active' : ''}`}>
            <span className="nav-icon">↔</span>
            <span className="nav-label">Medicine Requests</span>
          </Link>
          <Link to="/reservations" className={`nav-item ${isActive('/reservations') ? 'active' : ''}`}>
            <span className="nav-icon">#</span><span className="nav-label">Reservations</span>
          </Link>
          <Link to="/handovers" className={`nav-item ${isActive('/handovers') ? 'active' : ''}`}>
            <span className="nav-icon">QR</span><span className="nav-label">Donation Handovers</span>
          </Link>
          <Link
            to="/scanner"
            className={`nav-item ${isActive('/scanner') ? 'active' : ''}`}
          >
            <span className="nav-icon">📸</span>
            <span className="nav-label">Scanner</span>
          </Link>
          <Link to="/recalls" className={`nav-item ${location.pathname.startsWith('/recalls') ? 'active' : ''}`}>
            <span className="nav-icon">!</span><span className="nav-label">Recall Registry</span>
          </Link>
          <Link to="/recall-alerts" className={`nav-item ${isActive('/recall-alerts') ? 'active' : ''}`}>
            <span className="nav-icon">!</span>
            <span className="nav-label">Recall Alerts</span>
          </Link>
        </div>

        <div className="nav-section">
          <h3 className="nav-title">Account</h3>
          <Link to="/organization" className={`nav-item ${isActive('/organization') ? 'active' : ''}`}>
            <span className="nav-icon">ORG</span><span className="nav-label">Organization</span>
          </Link>
          <Link to="/reports/mine" className={`nav-item ${location.pathname.startsWith('/reports/') ? 'active' : ''}`}>
            <span className="nav-icon">!</span><span className="nav-label">My Reports</span>
          </Link>
          <Link to="/location" className={`nav-item ${isActive('/location') ? 'active' : ''}`}>
            <span className="nav-icon">+</span><span className="nav-label">Location &amp; Privacy</span>
          </Link>
          <Link
            to="/profile"
            className={`nav-item ${isActive('/profile') ? 'active' : ''}`}
          >
            <span className="nav-icon">👤</span>
            <span className="nav-label">Profile</span>
          </Link>
          {user?.id && <Link to={`/trust/users/${user.id}`}
            className={`nav-item ${location.pathname.startsWith('/trust/users/') ? 'active' : ''}`}>
            <span className="nav-icon">★</span><span className="nav-label">My Trust Profile</span>
          </Link>}
        </div>
      </nav>

      <div className="sidebar-footer">
        <button onClick={handleLogout} className="sidebar-logout">
          <span className="nav-icon">🚪</span>
          <span className="nav-label">Logout</span>
        </button>
      </div>
    </aside>
  )
}
