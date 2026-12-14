import { useState, useEffect, useCallback } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { ArrowLeft, ImageOff, Pencil, Trash2 } from 'lucide-react'
import { Sidebar } from '../components/Sidebar'
import { SafetyAssessment } from '../components/SafetyAssessment'
import { authenticatedRequest } from '../api'
import { formatExpiryDate } from '../utils/date'
import '../styles/MedicineDetail.css'
import '../styles/DonationMarketplace.css'

export function MedicineDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [medicine, setMedicine] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadMedicine = useCallback(async () => {
    try {
      setLoading(true)
      const data = await authenticatedRequest(`/medicines/${id}`)
      setMedicine(data)
      setError('')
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
      await authenticatedRequest(`/medicines/${id}`, { method: 'DELETE' })
      navigate('/medicines')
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

  if (loading) {
    return (
      <div className="dashboard-layout">
        <Sidebar />
        <main className="detail-main">
          <div className="loading" role="status">Loading medicine details...</div>
        </main>
      </div>
    )
  }

  if (error || !medicine) {
    return (
      <div className="dashboard-layout">
        <Sidebar />
        <main className="detail-main">
          <div className="error" role="alert">{error || 'Medicine not found'}</div>
          <Link to="/medicines" className="btn-back">
            <ArrowLeft size={16} aria-hidden="true" /> Back to Inventory
          </Link>
        </main>
      </div>
    )
  }

  const expiryDays = medicine.daysUntilExpiry

  return (
    <div className="dashboard-layout">
      <Sidebar />

      <main className="detail-main">
        <div className="detail-header">
          <div className="header-top">
            <Link to="/medicines" className="btn-back">
              <ArrowLeft size={16} aria-hidden="true" /> Back to Inventory
            </Link>
            <div className="header-actions">
              <Link to={`/medicines/${id}/edit`} className="btn-action edit">
                <Pencil size={16} aria-hidden="true" /> Edit
              </Link>
              <button onClick={handleDelete} className="btn-action delete">
                <Trash2 size={16} aria-hidden="true" /> Delete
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
              <div className="image-placeholder"><ImageOff size={28} aria-hidden="true" /><span>No image</span></div>
            )}
          </div>

          <div className="detail-info-section">
            <div className="status-card">
              <div className={`status-badge ${getStatusColor(medicine.status)}`}>
                {medicine.status}
              </div>
              <div className="expiry-info">
                <p className="expiry-date">
                  Expires: {formatExpiryDate(medicine.expiryDate)}
                </p>
                <p className={`expiry-days ${medicine.status.toLowerCase()}`}>
                  {expiryDays > 0 ? `${expiryDays} days remaining` : expiryDays === 0 ? 'Expires today' : 'Expired'}
                </p>
                <p>{medicine.recommendation}</p>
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
                <p>{medicine.safety?.eligible ? 'Yes' : 'No'}</p>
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

        <SafetyAssessment safety={medicine.safety} />
        <p>Correct missing or inaccurate label details using Edit Medicine. Ask an administrator to complete or renew safety verification.
          Incomplete records can remain in your inventory.</p>
        <button type="button" className="btn-secondary" onClick={loadMedicine}>Refresh safety assessment</button>
        <div className="detail-actions">
          <Link to={`/donations/new?medicineId=${id}`} className="btn-secondary">
            Create Donation Listing
          </Link>
          <Link to="/donations?mine=true" className="btn-secondary">My Donation Listings</Link>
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
