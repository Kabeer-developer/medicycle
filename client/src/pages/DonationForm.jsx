import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Sidebar } from '../components/Sidebar'
import { SafetyAssessment } from '../components/SafetyAssessment'
import { authenticatedRequest } from '../api'
import '../styles/AddMedicine.css'
import '../styles/DonationMarketplace.css'

function canList(medicine) {
  return medicine.safety?.eligible === true &&
    !(medicine.donationListings || []).some((listing) => listing.status === 'Active')
}

export function DonationForm() {
  const { id } = useParams()
  const isEdit = Boolean(id)
  const [params] = useSearchParams()
  const requestedMedicine = params.get('medicineId') || ''
  const navigate = useNavigate()
  const [medicines, setMedicines] = useState([])
  const [organization, setOrganization] = useState(null)
  const [listing, setListing] = useState(null)
  const [form, setForm] = useState({ medicineId: '', quantity: '', description: '', organizationId: '' })
  const [confirmed, setConfirmed] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    async function load() {
      setLoading(true)
      setError('')
      setLoadError('')
      try {
        if (isEdit) {
          const result = await authenticatedRequest(`/donations/${id}`, { signal: controller.signal })
          if (!result.canManage) throw new Error('You can only edit your own listings.')
          if (result.status === 'Cancelled') throw new Error('Cancelled listings cannot be edited.')
          if (active) {
            setListing(result)
            setForm({
              medicineId: result.medicine._id, quantity: String(result.quantity),
              description: result.description, organizationId: result.organization?._id || '',
            })
          }
        } else {
          const [inventory, organizationResult] = await Promise.all([
            authenticatedRequest('/medicines', { signal: controller.signal }),
            authenticatedRequest('/organizations/me', { signal: controller.signal }),
          ])
          if (active) {
            setMedicines(inventory)
            setOrganization(organizationResult.organization)
            const selected = inventory.find((medicine) => medicine._id === requestedMedicine)
            setForm({ medicineId: selected?._id || '', quantity: '', description: '', organizationId: '' })
            if (requestedMedicine && !selected) setError('That medicine was not found in your inventory.')
          }
        }
      } catch (err) {
        if (active && err.name !== 'AbortError') setLoadError(err.message)
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => { active = false; controller.abort() }
  }, [id, isEdit, requestedMedicine, refresh])

  const selected = medicines.find((medicine) => medicine._id === form.medicineId)
  const maximum = isEdit ? Math.floor(listing?.inventoryQuantity || 0) : Math.floor(selected?.quantity || 0)
  const reservedMinimum = isEdit ? Math.floor(listing?.reservedQuantity || 0) : 0
  const eligible = isEdit ? listing?.safety?.eligible === true : Boolean(selected && canList(selected))

  async function submit(event) {
    event.preventDefault()
    setError('')
    if (!eligible) {
      setError('Resolve the safety assessment and any existing listing before publishing. Refresh after corrections or admin verification.')
      return
    }
    const quantity = Number(form.quantity)
    if (!confirmed || !Number.isSafeInteger(quantity) || quantity < Math.max(1, reservedMinimum) || quantity > maximum) {
      setError('Confirm the pack is unused and enter a whole-number quantity within your inventory stock and not below the reserved quantity.')
      return
    }
    setSaving(true)
    try {
      const body = { quantity, description: form.description, unusedConfirmed: confirmed }
      if (!isEdit) body.medicineId = form.medicineId
      if (!isEdit && form.organizationId) body.organizationId = form.organizationId
      const result = await authenticatedRequest(isEdit ? `/donations/${id}` : '/donations', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      navigate(`/donations/${result._id}`)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="dashboard-layout">
      <Sidebar />
      <main className="add-medicine-main donation-page workflow-page listing-form-page">
        <Link className="listing-back" to="/donations?mine=true">Back to my listings</Link>
        <div className="form-header"><p className="workflow-eyebrow">YOUR DONATIONS</p>
          <h1>{isEdit ? 'Edit donation listing' : 'Create donation listing'}</h1></div>
        <p className="donation-notice">Use only unused, sealed stock marked for donation, with expiry after today (UTC).
          One active listing is allowed per medicine. No stock is deducted or reserved by publishing.
          Complete label information and a current administrator recall/restriction verification are required.
          Incomplete inventory can still be saved, but cannot be published.</p>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {loadError && <div className="alert alert-error" role="alert">
          Unable to load {isEdit ? 'the listing' : 'your inventory'}: {loadError}
          <button type="button" className="listing-retry" onClick={() => setRefresh((value) => value + 1)}>Retry</button>
        </div>}
        {loading ? <p role="status">{isEdit ? 'Loading listing...' : 'Loading inventory...'}</p> : !loadError && ((isEdit ? Boolean(listing) : medicines.length > 0) ? (
          <form onSubmit={submit} className="medicine-form form-container">
            {isEdit ? <p>Medicine: <strong>{listing.medicine.name}</strong> | Current status: {listing.status}</p> : (
              <div className="form-group">
                <label htmlFor="donation-medicine">Medicine from inventory *</label>
                <select id="donation-medicine" required value={form.medicineId} disabled={saving}
                  onChange={(event) => {
                    setForm({ ...form, medicineId: event.target.value, quantity: '' })
                    setConfirmed(false)
                  }}>
                  <option value="">Select a medicine to review eligibility</option>
                  {medicines.map((medicine) => <option key={medicine._id} value={medicine._id}>
                    {medicine.name} {medicine.strength || ''} | {canList(medicine) ? 'Eligible' : 'Not ready'} | Stock: {medicine.quantity}
                  </option>)}
                </select>
              </div>
            )}
            {!isEdit && organization?.verifiedBadge && organization.status === 'Active' && (
              <div className="form-group">
                <label htmlFor="donation-organization">Publish as</label>
                <select id="donation-organization" value={form.organizationId} disabled={saving}
                  onChange={(event) => setForm({ ...form, organizationId: event.target.value })}>
                  <option value="">My individual account</option>
                  <option value={organization._id}>{organization.name} (verified {organization.type})</option>
                </select>
                <small>Organization donations require a verified active profile and inventory linked to that organization.</small>
              </div>
            )}
            {(selected || listing) && <SafetyAssessment safety={isEdit ? listing.safety : selected.safety} />}
            {selected && !canList(selected) && <p>
              <Link to={`/medicines/${selected._id}`}>Review inventory details and required corrections</Link>.
              {' '}If an active listing already exists, edit or cancel it first. Reload this page after any corrections.
            </p>}
            <div className="form-group">
              <label htmlFor="donation-quantity">Donation quantity *</label>
              <input id="donation-quantity" type="number" min={Math.max(1, reservedMinimum)} max={maximum} step="1" required
                value={form.quantity} disabled={saving || !form.medicineId}
                onChange={(event) => setForm({ ...form, quantity: event.target.value })} />
              <small>Available inventory stock: {maximum} unit(s). {reservedMinimum > 0
                ? `${reservedMinimum} unit(s) are reserved and cannot be removed from the listing.`
                : 'Reduce or cancel this listing before lowering inventory below the listed quantity.'}</small>
            </div>
            <div className="form-group">
              <label htmlFor="donation-description">Donation description</label>
              <textarea id="donation-description" rows="5" maxLength="2000" value={form.description} disabled={saving}
                placeholder="Describe the unused pack and relevant storage information. Do not include contact or sensitive personal information."
                onChange={(event) => setForm({ ...form, description: event.target.value })} />
              <small>{form.description.length}/2000 characters</small>
            </div>
            <label className="donation-confirm">
              <input type="checkbox" required checked={confirmed} disabled={saving}
                onChange={(event) => setConfirmed(event.target.checked)} />
              I confirm these units are unused, sealed, and match the inventory details.
            </label>
            <div className="donation-actions">
              <button className="btn-primary" type="submit" disabled={saving || !form.medicineId || maximum < 1 || !eligible}>
                {saving ? 'Saving...' : isEdit ? 'Save listing changes' : 'Publish donation listing'}
              </button>
              <Link to={isEdit ? `/donations/${id}` : '/donations?mine=true'}>Cancel</Link>
            </div>
          </form>
        ) : !isEdit && (
          <div className="empty-state"><h2>No eligible inventory available</h2>
            <p>Check stock, donation availability, packaging, expiry, and existing active listings.</p>
            <Link to="/medicines">Review inventory</Link>
          </div>
        ))}
      </main>
    </div>
  )
}
