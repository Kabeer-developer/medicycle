import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import './App.css'
import { getHealth } from './api'
import { useAuth } from './contexts/AuthContext'

function App() {
  const [health, setHealth] = useState(null)
  const [error, setError] = useState('')
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    let active = true

    getHealth()
      .then((result) => {
        if (active) setHealth(result)
      })
      .catch((requestError) => {
        if (active) setError(requestError.message)
      })

    return () => {
      active = false
    }
  }, [])

  const apiConnected = health?.status === 'ok'

  async function handleLogout() {
    await logout()
    navigate('/')
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="MediCycle AI home">
          <span className="brand-mark" aria-hidden="true">M</span>
          <span>MediCycle <span className="brand-accent">AI</span></span>
        </a>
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

      <main className="page-content">
        <section className="welcome-panel" aria-labelledby="welcome-title">
          <div className="welcome-copy">
            <p className="eyebrow">WELCOME TO MEDICYCLE</p>
            <h1 id="welcome-title">Make every medicine count.</h1>
            <p className="welcome-description">
              A thoughtful way to manage medicine inventory, keep an eye on expiry,
              and support safe community donations.
            </p>
            {!user && (
              <div className="welcome-actions">
                <Link to="/register" className="btn btn-primary">
                  Get Started
                </Link>
                <Link to="/login" className="btn btn-secondary">
                  Sign In
                </Link>
              </div>
            )}
            {user && (
              <div className="welcome-actions">
                <Link to="/dashboard" className="btn btn-primary">
                  Go to Dashboard
                </Link>
              </div>
            )}
          </div>
          <div className="welcome-decoration" aria-hidden="true">
            <span className="decoration-leaf">+</span>
            <span className="decoration-ring" />
          </div>
        </section>

        <section className="foundation-section" aria-labelledby="foundation-title">
          <div className="section-heading">
            <div>
              <p className="eyebrow">PROJECT FOUNDATION</p>
              <h2 id="foundation-title">Your workspace is taking shape</h2>
            </div>
            <span className="environment-tag">Development environment</span>
          </div>

          <div className="status-grid">
            <article className="status-card">
              <div className="status-icon frontend-icon" aria-hidden="true">01</div>
              <div>
                <p className="status-label">Frontend</p>
                <h3>React + Vite</h3>
                <span className="status-detail">Application is running</span>
              </div>
              <span className="status-indicator online" aria-label="Running" />
            </article>

            <article className="status-card">
              <div className="status-icon backend-icon" aria-hidden="true">02</div>
              <div>
                <p className="status-label">Backend API</p>
                <h3>{error ? 'Connection issue' : apiConnected ? 'Connected' : 'Checking connection'}</h3>
                <span className="status-detail">
                  {error || (health ? 'Express health check passed' : 'Waiting for API response')}
                </span>
              </div>
              <span
                className={`status-indicator ${error ? 'offline' : apiConnected ? 'online' : 'pending'}`}
                aria-label={error ? 'Connection issue' : apiConnected ? 'Connected' : 'Checking'}
              />
            </article>

            <article className="status-card">
              <div className="status-icon database-icon" aria-hidden="true">03</div>
              <div>
                <p className="status-label">MongoDB</p>
                <h3>{health?.database === 'connected' ? 'Connected' : 'Not connected'}</h3>
                <span className="status-detail">
                  {health?.database === 'connected'
                    ? 'Database connection is ready'
                    : 'Configure MONGODB_URI in server/.env'}
                </span>
              </div>
              <span
                className={`status-indicator ${health?.database === 'connected' ? 'online' : 'pending'}`}
                aria-label={health?.database === 'connected' ? 'Connected' : 'Not connected'}
              />
            </article>
          </div>
        </section>

        <footer className="page-footer">
          <span>Built for safer medicine reuse.</span>
          <span>MediCycle AI <span aria-hidden="true">·</span> Project setup</span>
        </footer>
      </main>
    </div>
  )
}

export default App
