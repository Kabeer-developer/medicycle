import { useState, useEffect } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Sidebar } from '../components/Sidebar'
import { authenticatedRequest } from '../api'
import '../styles/AddMedicine.css'

export function AddMedicineForm() {
  const navigate = useNavigate()
  const { id } = useParams()
  const isEdit = !!id

  const [form, setForm] = useState({
    name: '',
    genericName: '',
    strength: '',
    form: 'Tablet',
    manufacturer: '',
    batchNumber: '',
    quantity: '',
    expiryDate: '',
    packagingCondition: 'Sealed',
    imageUrl: '',
    availableForDonation: true,
    notes: '',
  })

  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [loading, setLoading] = useState(false)
  const [loadedId, setLoadedId] = useState(null)
  const [loadError, setLoadError] = useState(null)
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    if (!isEdit) return
    let active = true
    const controller = new AbortController()
    async function loadMedicine() {
      try {
        const data = await authenticatedRequest(`/medicines/${id}`, { offlineFallback: false, signal: controller.signal })
        if (active) {
          setForm({ ...data, expiryDate: data.expiryDate.split('T')[0] })
          setLoadedId(id)
          setLoadError(null)
        }
      } catch (err) {
        if (active && err.name !== 'AbortError') setLoadError({ id, message: err.message || 'Unable to load medicine.' })
      }
    }
    loadMedicine()
    return () => {
      active = false
      controller.abort()
    }
  }, [id, isEdit, retry])

  function handleChange(e) {
    const { name, value, type, checked } = e.target
    setForm((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setSuccess('')
    setLoading(true)

    try {
      if (!form.name || !form.expiryDate || form.quantity === '' || form.quantity == null) {
        setError('Please fill in all required fields')
        setLoading(false)
        return
      }

      if (!isEdit && Number(form.quantity) <= 0) {
        setError('Quantity must be greater than zero when adding a medicine.')
        return
      }

      const method = isEdit ? 'PUT' : 'POST'
      await authenticatedRequest(isEdit ? `/medicines/${id}` : '/medicines', {
        method,
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(form),
      })

      setSuccess(isEdit ? 'Medicine updated!' : 'Medicine added!')
      setTimeout(() => {
        navigate('/medicines')
      }, 1500)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="dashboard-layout">
      <Sidebar />

      <main className="add-medicine-main">
        <div className="form-header">
          <h1>{isEdit ? 'Edit Medicine' : 'Add New Medicine'}</h1>
        </div>

        <div className="form-container">
          {error && <div className="alert alert-error" role="alert">{error}</div>}
          {success && <div className="alert alert-success" role="status">{success}</div>}

          {isEdit && loadedId !== id ? (
            loadError?.id === id ? (
              <div className="medicine-form">
                <p className="alert alert-error" role="alert">{loadError.message}</p>
                <button type="button" className="mc-button mc-button--secondary" onClick={() => { setLoadError(null); setRetry((value) => value + 1) }}>Retry</button>
                {' '}<button type="button" className="mc-button mc-button--ghost" onClick={() => navigate('/medicines')}>Back to inventory</button>
              </div>
            ) : <p className="medicine-form mc-loading" role="status">Loading medicine...</p>
          ) : <form onSubmit={handleSubmit} className="medicine-form">
            <fieldset className="form-section">
              <legend>Basic Information</legend>

              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="medicine-name">Medicine Name *</label>
                  <input
                    id="medicine-name"
                    type="text"
                    name="name"
                    value={form.name}
                    onChange={handleChange}
                    placeholder="e.g., Aspirin"
                    required
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="medicine-generic">Generic Name</label>
                  <input
                    id="medicine-generic"
                    type="text"
                    name="genericName"
                    value={form.genericName}
                    onChange={handleChange}
                    placeholder="e.g., Acetylsalicylic Acid"
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="medicine-strength">Strength</label>
                  <input
                    id="medicine-strength"
                    type="text"
                    name="strength"
                    value={form.strength}
                    onChange={handleChange}
                    placeholder="e.g., 500mg"
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="medicine-form">Form</label>
                  <select id="medicine-form" name="form" value={form.form} onChange={handleChange}>
                    <option value="Tablet">Tablet</option>
                    <option value="Capsule">Capsule</option>
                    <option value="Liquid">Liquid</option>
                    <option value="Injection">Injection</option>
                    <option value="Topical">Topical</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>
            </fieldset>

            <fieldset className="form-section">
              <legend>Details</legend>

              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="medicine-manufacturer">Manufacturer</label>
                  <input
                    id="medicine-manufacturer"
                    type="text"
                    name="manufacturer"
                    value={form.manufacturer}
                    onChange={handleChange}
                    placeholder="Manufacturer name"
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="medicine-batch">Batch Number</label>
                  <input
                    id="medicine-batch"
                    type="text"
                    name="batchNumber"
                    value={form.batchNumber}
                    onChange={handleChange}
                    placeholder="Batch number"
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="medicine-quantity">Quantity *</label>
                  <input
                    id="medicine-quantity"
                    type="number"
                    name="quantity"
                    value={form.quantity}
                    onChange={handleChange}
                    placeholder={isEdit ? '0' : '1'}
                    min={isEdit ? '0' : '1'}
                    required
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="medicine-expiry">Expiry Date *</label>
                  <input
                    id="medicine-expiry"
                    type="date"
                    name="expiryDate"
                    value={form.expiryDate}
                    onChange={handleChange}
                    required
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="form-group full">
                  <label htmlFor="medicine-packaging">Packaging Condition</label>
                  <select
                    id="medicine-packaging"
                    name="packagingCondition"
                    value={form.packagingCondition}
                    onChange={handleChange}
                  >
                    <option value="Sealed">Sealed</option>
                    <option value="Open">Open</option>
                    <option value="Damaged">Damaged</option>
                  </select>
                </div>
              </div>

              <div className="form-row">
                <div className="form-group full">
                  <label htmlFor="medicine-image">Medicine Image URL</label>
                  <input
                    id="medicine-image"
                    type="url"
                    name="imageUrl"
                    value={form.imageUrl}
                    onChange={handleChange}
                    placeholder="https://example.com/image.jpg"
                  />
                </div>
              </div>
            </fieldset>

            <fieldset className="form-section">
              <legend>Additional Options</legend>

              <div className="form-row">
                <div className="form-group checkbox-group">
                  <input
                    type="checkbox"
                    name="availableForDonation"
                    checked={form.availableForDonation}
                    onChange={handleChange}
                    id="availableDonation"
                  />
                  <label htmlFor="availableDonation">Available for Donation</label>
                </div>
              </div>

              <div className="form-row">
                <div className="form-group full">
                  <label htmlFor="medicine-notes">Notes</label>
                  <textarea
                    id="medicine-notes"
                    name="notes"
                    value={form.notes}
                    onChange={handleChange}
                    placeholder="Any additional notes..."
                    rows="4"
                  />
                </div>
              </div>
            </fieldset>

            <div className="form-actions">
              <button type="submit" disabled={loading} className="btn-submit">
                {loading ? 'Saving...' : isEdit ? 'Update Medicine' : 'Add Medicine'}
              </button>
              <button
                type="button"
                onClick={() => navigate('/medicines')}
                className="btn-cancel"
              >
                Cancel
              </button>
            </div>
          </form>}
        </div>
      </main>
    </div>
  )
}
