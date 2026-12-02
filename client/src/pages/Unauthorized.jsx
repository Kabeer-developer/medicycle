import { Header } from '../components/Header'

export function Unauthorized() {
  return (
    <div className="app-shell">
      <Header />
      <div className="min-h-screen bg-gradient-to-br from-red-50 to-orange-50 flex items-center justify-center px-4">
        <div className="text-center">
          <h1 className="text-5xl font-bold text-red-600 mb-4">403</h1>
          <h2 className="text-2xl font-semibold text-gray-900 mb-4">Access Denied</h2>
          <p className="text-gray-600 mb-8">You do not have permission to access this resource.</p>
          <a href="/dashboard" className="bg-green-600 hover:bg-green-700 text-white font-semibold py-2 px-6 rounded-lg transition">
            Return to Dashboard
          </a>
        </div>
      </div>
    </div>
  )
}
