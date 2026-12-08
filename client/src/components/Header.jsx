import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import '../App.css'

export function Header() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  async function handleLogout() {
    await logout()
    navigate('/')
  }

  return (
    <header className="home-header">
      <Link to="/" className="home-brand" aria-label="MediCycle home">
        <span className="home-brand-mark" aria-hidden="true">M</span>
        <span>MediCycle<span className="home-brand-accent">.</span></span>
      </Link>
      <nav className="home-nav" aria-label="Main navigation">
        <a href="/#why-medicycle">Why MediCycle</a>
        <a href="/#how-it-works">How it works</a>
        <div className="home-account-nav">
          {user ? (
            <>
              <Link to="/dashboard" className="home-nav-dashboard">Dashboard</Link>
              <Link to="/profile" className="home-nav-profile">Profile</Link>
              <button type="button" onClick={handleLogout} className="home-nav-signup">
                Log out
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="home-nav-login">Log in</Link>
              <Link to="/register" className="home-nav-signup">Create account</Link>
            </>
          )}
        </div>
      </nav>
    </header>
  )
}
