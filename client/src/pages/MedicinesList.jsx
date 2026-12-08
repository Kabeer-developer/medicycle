import { useEffect, useState, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { Sidebar } from '../components/Sidebar'
import { authenticatedRequest } from '../api'
import '../styles/MedicinesList.css'

export function MedicinesList() {
  const [medicines, setMedicines] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filters, setFilters] = useState({ status: '', search: '', sortBy: '' })

  const loadMedicines = useCallback(async () => {
    try {
      setLoading(true)
      setError('')
      const params = new URLSearchParams()

      if (filters.status) params.append('status', filters.status)
      if (filters.search) params.append('search', filters.search)
      if (filters.sortBy) params.append('sortBy', filters.sortBy)

      setMedicines(await authenticatedRequest(`/medicines?${params}`))
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [filters])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadMedicines()
  }, [loadMedicines])

  async function deleteMedicine(id) {
    if (!window.confirm('Are you sure you want to delete this medicine?')) return

    try {
      await authenticatedRequest(`/medicines/${id}`, { method: 'DELETE' })
      setMedicines(medicines.filter((m) => m._id !== id))
    } catch (err) {
      setError(err.message)
    }
  }

  const getStatusColor = (status) => {
    switch (status) {
      case 'Available':
        return 'available'
      case 'Expiring':
        return 'expiring'
      case 'Expired':
        return 'expired'
      default:
        return ''
    }
  }

  return (
    <div className="dashboard-layout">
      <Sidebar />

      <main className="medicines-main">
        <div className="medicines-header">
          <h1>My Medicines</h1>
          <Link to="/medicines/add" className="btn-add-medicine">
            ➕ Add Medicine
          </Link>
        </div>

        <div className="medicines-filters">
          <input
            type="text"
            placeholder="Search medicines..."
            value={filters.search}
            onChange={(e) => setFilters({ ...filters, search: e.target.value })}
            className="filter-input"
          />

          <select
            value={filters.status}
            onChange={(e) => setFilters({ ...filters, status: e.target.value })}
            className="filter-select"
          >
            <option value="">All Status</option>
            <option value="Available">Available</option>
            <option value="Expiring">Expiring Soon</option>
            <option value="Expired">Expired</option>
          </select>
          <select aria-label="Sort medicines" className="filter-select" value={filters.sortBy}
            onChange={(event) => setFilters({ ...filters, sortBy: event.target.value })}>
            <option value="">Newest added</option>
            <option value="expiry">Earliest expiry</option>
            <option value="expiry-desc">Latest expiry</option>
          </select>
        </div>

        {loading ? (
          <div className="loading">Loading medicines...</div>
        ) : error ? (
          <div className="error">{error}</div>
        ) : medicines.length > 0 ? (
          <div className="medicines-table">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Strength</th>
                  <th>Quantity</th>
                  <th>Expiry Date</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {medicines.map((medicine) => (
                  <tr key={medicine._id}>
                    <td>
                      <Link to={`/medicines/${medicine._id}`} className="medicine-link">
                        {medicine.name}
                      </Link>
                    </td>
                    <td>{medicine.strength || '-'}</td>
                    <td>{medicine.quantity}</td>
                    <td>{new Date(medicine.expiryDate).toLocaleDateString()}</td>
                    <td>
                      <span className={`status-badge ${getStatusColor(medicine.status)}`}>
                        {medicine.status}
                      </span>
                    </td>
                    <td className="actions">
                      <Link to={`/medicines/${medicine._id}/edit`} className="btn-small edit">
                        Edit
                      </Link>
                      <button
                        onClick={() => deleteMedicine(medicine._id)}
                        className="btn-small delete"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <div className="empty-icon">📭</div>
            <h3>No medicines yet</h3>
            <p>Add your first medicine to get started managing your inventory.</p>
            <Link to="/medicines/add" className="btn-add-medicine">
              ➕ Add Medicine
            </Link>
          </div>
        )}
      </main>
    </div>
  )
}
