import { useState, useEffect, useCallback } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { Sidebar } from '../components/Sidebar'
import '../styles/MedicineDetail.css'

export function MedicineDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [medicine, setMedicine] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadMedicine = useCallback(async () => {
    try {
      setLoading(true)
      const token = localStorage.getItem('accessToken')
      const res = await fetch(`/api/medicines/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      })

      if (res.ok) {
        const data = await res.json()
        setMedicine(data)
        setError('')
      } else {
        setError('Medicine not found')
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadMedicine()
  }, [loadMedicine])

  async function handleDelete() {
    if (!window.confirm('Are you sure you want to delete this medicine?')) return

    try {
      const token = localStorage.getItem('accessToken')
      const res = await fetch(`/api/medicines/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })

      if (res.ok) {
        navigate('/medicines')
      } else {
        setError('Failed to delete medicine')
      }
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

  const getStatusIcon = (status) => {
    switch (status) {
      case 'Available':
        return '✅'
      case 'Expiring':
        return '⚠️'
      case 'Expired':
        return '❌'
      default:
        return '❓'
    }
  }

  const getDaysUntilExpiry = (expiryDate) => {
    const today = new Date()
    const expiry = new Date(expiryDate)
    const diff = expiry - today
    const days = Math.ceil(diff / (1000 * 60 * 60 * 24))
    return days
  }

  if (loading) {
    return (
      <div className="dashboard-layout">
        <Sidebar />
        <main className="detail-main">
          <div className="loading">Loading medicine details...</div>
        </main>
      </div>
    )
  }

  if (error || !medicine) {
    return (
      <div className="dashboard-layout">
        <Sidebar />
        <main className="detail-main">
          <div className="error">{error || 'Medicine not found'}</div>
          <Link to="/medicines" className="btn-back">
            ← Back to Inventory
          </Link>
        </main>
      </div>
    )
  }

  const expiryDays = getDaysUntilExpiry(medicine.expiryDate)

  return (
    <div className="dashboard-layout">
      <Sidebar />

      <main className="detail-main">
        <div className="detail-header">
          <div className="header-top">
            <Link to="/medicines" className="btn-back">
              ← Back to Inventory
            </Link>
            <div className="header-actions">
              <Link to={`/medicines/${id}/edit`} className="btn-action edit">
                ✏️ Edit
              </Link>
              <button onClick={handleDelete} className="btn-action delete">
                🗑️ Delete
              </button>
            </div>
          </div>

          <h1>{medicine.name}</h1>
          {medicine.genericName && <p className="generic-name">{medicine.genericName}</p>}
        </div>

        <div className="detail-container">
          <div className="detail-image-section">
            {medicine.imageUrl ? (
              <img src={medicine.imageUrl} alt={medicine.name} className="medicine-image" />
            ) : (
              <div className="image-placeholder">📷 No Image</div>
            )}
          </div>

          <div className="detail-info-section">
            <div className="status-card">
              <div className={`status-badge ${getStatusColor(medicine.status)}`}>
                {getStatusIcon(medicine.status)} {medicine.status}
              </div>
              <div className="expiry-info">
                <p className="expiry-date">
                  Expires: {new Date(medicine.expiryDate).toLocaleDateString()}
                </p>
                <p className={`expiry-days ${expiryDays <= 0 ? 'expired' : expiryDays <= 30 ? 'expiring' : 'available'}`}>
                  {expiryDays > 0 ? `${expiryDays} days remaining` : expiryDays === 0 ? 'Expires today' : 'Expired'}
                </p>
              </div>
            </div>

            <div className="info-grid">
              <div className="info-item">
                <label>Strength</label>
                <p>{medicine.strength || '-'}</p>
              </div>
              <div className="info-item">
                <label>Form</label>
                <p>{medicine.form || '-'}</p>
              </div>
              <div className="info-item">
                <label>Quantity</label>
                <p>{medicine.quantity} units</p>
              </div>
              <div className="info-item">
                <label>Manufacturer</label>
                <p>{medicine.manufacturer || '-'}</p>
              </div>
              <div className="info-item">
                <label>Batch Number</label>
                <p>{medicine.batchNumber || '-'}</p>
              </div>
              <div className="info-item">
                <label>Packaging Condition</label>
                <p>{medicine.packagingCondition || '-'}</p>
              </div>
              <div className="info-item">
                <label>Available for Donation</label>
                <p>{medicine.availableForDonation ? '✅ Yes' : '❌ No'}</p>
              </div>
              <div className="info-item">
                <label>Added On</label>
                <p>{new Date(medicine.createdAt).toLocaleDateString()}</p>
              </div>
            </div>

            {medicine.notes && (
              <div className="notes-section">
                <h3>Notes</h3>
                <p>{medicine.notes}</p>
              </div>
            )}
          </div>
        </div>

        <div className="detail-actions">
          <Link to={`/medicines/${id}/edit`} className="btn-primary">
            Edit Medicine
          </Link>
          <Link to="/medicines" className="btn-secondary">
            Back to List
          </Link>
        </div>
      </main>
    </div>
  )
}
