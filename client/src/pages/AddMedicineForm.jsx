import { useState, useEffect, useCallback } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Sidebar } from '../components/Sidebar'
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

  const loadMedicine = useCallback(async () => {
    try {
      const token = localStorage.getItem('accessToken')
      const res = await fetch(`/api/medicines/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      })

      if (res.ok) {
        const data = await res.json()
        setForm({
          ...data,
          expiryDate: data.expiryDate.split('T')[0],
        })
      } else {
        setError('Failed to load medicine')
      }
    } catch (err) {
      setError(err.message)
    }
  }, [id])

  useEffect(() => {
    if (isEdit) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      loadMedicine()
    }
  }, [isEdit, loadMedicine])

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
      if (!form.name || !form.expiryDate || !form.quantity) {
        setError('Please fill in all required fields')
        setLoading(false)
        return
      }

      const token = localStorage.getItem('accessToken')
      const method = isEdit ? 'PUT' : 'POST'
      const url = isEdit ? `/api/medicines/${id}` : '/api/medicines'

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(form),
      })

      if (res.ok) {
        setSuccess(isEdit ? 'Medicine updated!' : 'Medicine added!')
        setTimeout(() => {
          navigate('/medicines')
        }, 1500)
      } else {
        const data = await res.json()
        setError(data.error || 'Failed to save medicine')
      }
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
          {error && <div className="alert alert-error">{error}</div>}
          {success && <div className="alert alert-success">{success}</div>}

          <form onSubmit={handleSubmit} className="medicine-form">
            <fieldset className="form-section">
              <legend>Basic Information</legend>

              <div className="form-row">
                <div className="form-group">
                  <label>Medicine Name *</label>
                  <input
                    type="text"
                    name="name"
                    value={form.name}
                    onChange={handleChange}
                    placeholder="e.g., Aspirin"
                    required
                  />
                </div>

                <div className="form-group">
                  <label>Generic Name</label>
                  <input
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
                  <label>Strength</label>
                  <input
                    type="text"
                    name="strength"
                    value={form.strength}
                    onChange={handleChange}
                    placeholder="e.g., 500mg"
                  />
                </div>

                <div className="form-group">
                  <label>Form</label>
                  <select name="form" value={form.form} onChange={handleChange}>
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
                  <label>Manufacturer</label>
                  <input
                    type="text"
                    name="manufacturer"
                    value={form.manufacturer}
                    onChange={handleChange}
                    placeholder="Manufacturer name"
                  />
                </div>

                <div className="form-group">
                  <label>Batch Number</label>
                  <input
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
                  <label>Quantity *</label>
                  <input
                    type="number"
                    name="quantity"
                    value={form.quantity}
                    onChange={handleChange}
                    placeholder="0"
                    min="0"
                    required
                  />
                </div>

                <div className="form-group">
                  <label>Expiry Date *</label>
                  <input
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
                  <label>Packaging Condition</label>
                  <select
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
                  <label>Medicine Image URL</label>
                  <input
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
                  <label>Notes</label>
                  <textarea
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
          </form>
        </div>
      </main>
    </div>
  )
}
