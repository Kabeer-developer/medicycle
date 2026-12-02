import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import '../styles/Sidebar.css'

export function Sidebar() {
  const location = useLocation()
  const { logout } = useAuth()
  const navigate = useNavigate()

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
        </div>

        <div className="nav-section">
          <h3 className="nav-title">Account</h3>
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
