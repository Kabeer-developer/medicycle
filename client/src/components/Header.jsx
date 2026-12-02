import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

export function Header() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  async function handleLogout() {
    await logout()
    navigate('/')
  }

  return (
    <header className="topbar">
      <Link to="/" className="brand" aria-label="MediCycle AI home">
        <span className="brand-mark" aria-hidden="true">M</span>
        <span>MediCycle <span className="brand-accent">AI</span></span>
      </Link>
      <div className="topbar-content">
        <span className="topbar-label">Medicine care, made circular</span>
        <nav className="topbar-nav">
          {user ? (
            <>
              <span className="user-email">{user.email}</span>
              <Link to="/dashboard" className="nav-link">Dashboard</Link>
              <Link to="/profile" className="nav-link">Profile</Link>
              <button onClick={handleLogout} className="nav-button logout-button">
                Logout
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="nav-link">Login</Link>
              <Link to="/register" className="nav-button register-button">Sign Up</Link>
            </>
          )}
        </nav>
      </div>
    </header>
  )
}
