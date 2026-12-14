import { Header } from '../components/Header'
import { Link } from 'react-router-dom'

export function Unauthorized() {
  return (
    <div className="home-page">
      <Header />
      <main className="min-h-screen bg-mc-canvas flex items-center justify-center px-4 py-12">
        <div className="mc-card text-center">
          <p className="mc-badge mc-badge--danger mb-4">403</p>
          <h1 className="text-2xl font-semibold text-mc-ink mb-4">Access Denied</h1>
          <p className="mb-8">You do not have permission to access this resource.</p>
          <Link to="/dashboard" className="mc-button mc-button--primary">
            Return to Dashboard
          </Link>
        </div>
      </main>
    </div>
  )
}
