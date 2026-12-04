import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { authenticatedRequest } from '../api'
import '../styles/Sidebar.css'

export function Sidebar() {
  const location = useLocation()
  const { logout, user } = useAuth()
  const navigate = useNavigate()
  const [recallAlerts, setRecallAlerts] = useState(null)
  const [alertError, setAlertError] = useState('')
  const [requestAlerts, setRequestAlerts] = useState(null)
  const [requestAlertError, setRequestAlertError] = useState('')
  useEffect(() => {
    let active = true
    let controller
    async function load() {
      controller?.abort()
      controller = new AbortController()
      try {
        const result = await authenticatedRequest('/recalls/notifications?unread=true', { signal: controller.signal })
        if (active) { setRecallAlerts(result.unread); setAlertError('') }
      } catch (error) {
        if (active && error.name !== 'AbortError') setAlertError('Recall alert count unavailable')
      }
    }
    load()
    const timer = setInterval(load, 60000)
    window.addEventListener('focus', load)
    window.addEventListener('recall-alert-read', load)
    return () => {
      active = false
      controller?.abort()
      clearInterval(timer)
      window.removeEventListener('focus', load)
      window.removeEventListener('recall-alert-read', load)
    }
  }, [])
  useEffect(() => {
    let active = true
    let controller
    async function load() {
      controller?.abort()
      controller = new AbortController()
      try {
        const result = await authenticatedRequest('/requests/notifications?unread=true', { signal: controller.signal })
        if (active) { setRequestAlerts(result.unread); setRequestAlertError('') }
      } catch (error) {
        if (active && error.name !== 'AbortError') setRequestAlertError('Request alert count unavailable')
      }
    }
    load()
    const timer = setInterval(load, 60000)
    window.addEventListener('focus', load)
    window.addEventListener('request-notification-read', load)
    window.addEventListener('request-updated', load)
    return () => {
      active = false
      controller?.abort()
      clearInterval(timer)
      window.removeEventListener('focus', load)
      window.removeEventListener('request-notification-read', load)
      window.removeEventListener('request-updated', load)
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
          <Link to="/safety/reviews" className={`nav-item ${isActive('/safety/reviews') ? 'active' : ''}`}>
            <span className="nav-icon">!</span>
            <span className="nav-label">Safety Reviews</span>
          </Link>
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
          <Link to="/requests" title={requestAlertError || 'Medicine requests'}
            className={`nav-item ${isActive('/requests') ? 'active' : ''}`}>
            <span className="nav-icon">↔</span>
            <span className="nav-label">{requestAlertError || `Medicine Requests${requestAlerts === null ? '' : ` (${requestAlerts})`}`}</span>
          </Link>
          <Link to="/reservations" className={`nav-item ${isActive('/reservations') ? 'active' : ''}`}>
            <span className="nav-icon">#</span><span className="nav-label">Reservations</span>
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
          <Link to="/recall-alerts" title={alertError || 'Recall alerts'}
            className={`nav-item ${isActive('/recall-alerts') ? 'active' : ''}`}>
            <span className="nav-icon">!</span>
            <span className="nav-label">{alertError || `Recall Alerts${recallAlerts === null ? '' : ` (${recallAlerts})`}`}</span>
          </Link>
        </div>

        <div className="nav-section">
          <h3 className="nav-title">Account</h3>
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
