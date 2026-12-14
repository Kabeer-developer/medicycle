import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Sidebar } from '../components/Sidebar'
import { authenticatedRequest } from '../api'
import { useAuth } from '../contexts/AuthContext'
import '../styles/MedicinesList.css'
import '../styles/DonationMarketplace.css'
import '../styles/Organization.css'

const typeOptions = [
  ['NGO', 'NGO'],
  ['Pharmacy', 'Pharmacy'],
  ['Charity', 'Charity'],
  ['CommunityOrganization', 'Community organization'],
]

function emptyForm(email = '') {
  return {
    name: '', type: 'NGO', registrationNumber: '', description: '',
    contactEmail: email, contactPhone: '',
    address: { street: '', city: '', region: '', postalCode: '', country: '' },
  }
}

function profileForm(organization) {
  return {
    name: organization.name, type: organization.type,
    registrationNumber: organization.registrationNumber,
    description: organization.description || '',
    contactEmail: organization.contactEmail, contactPhone: organization.contactPhone || '',
    address: { street: '', region: '', postalCode: '', ...organization.address },
  }
}

export function OrganizationDashboard() {
  const { user } = useAuth()
  const [organization, setOrganization] = useState(null)
  const [dashboard, setDashboard] = useState(null)
  const [medicines, setMedicines] = useState([])
  const [form, setForm] = useState(() => emptyForm(user?.email || ''))
  const [medicineId, setMedicineId] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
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
        const [profile, inventory] = await Promise.all([
          authenticatedRequest('/organizations/me', { signal: controller.signal }),
          authenticatedRequest('/medicines', { signal: controller.signal }),
        ])
        const result = profile.organization
          ? await authenticatedRequest('/organizations/me/dashboard', { signal: controller.signal })
          : null
        if (!active) return
        setOrganization(profile.organization)
        setMedicines(inventory)
        setDashboard(result)
        setForm(profile.organization ? profileForm(profile.organization) : emptyForm(user?.email || ''))
      } catch (err) {
        if (active && err.name !== 'AbortError') setLoadError(err.message)
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => { active = false; controller.abort() }
  }, [refresh, user?.email])

  function setField(key, value) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function setAddressField(key, value) {
    setForm((current) => ({ ...current, address: { ...current.address, [key]: value } }))
  }

  async function saveProfile(event) {
    event.preventDefault()
    setBusy('profile')
    setError('')
    try {
      await authenticatedRequest(organization ? '/organizations/me' : '/organizations', {
        method: organization ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      setRefresh((value) => value + 1)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  async function uploadDocument(event) {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file) return
    setBusy('document')
    setError('')
    try {
      const body = new FormData()
      body.append('document', file)
      await authenticatedRequest('/organizations/me/documents', { method: 'POST', body })
      setRefresh((value) => value + 1)
    } catch (err) {
      setError(err.message)
    } finally {
      input.value = ''
      setBusy('')
    }
  }

  async function changeInventory(action, id) {
    setBusy(`inventory:${id}`)
    setError('')
    try {
      await authenticatedRequest(action === 'add'
        ? '/organizations/me/inventory'
        : `/organizations/me/inventory/${id}`, {
        method: action === 'add' ? 'POST' : 'DELETE',
        ...(action === 'add' ? {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ medicineId: id }),
        } : {}),
      })
      setMedicineId('')
      setRefresh((value) => value + 1)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  async function downloadDocument(document) {
    setBusy(`download:${document._id}`)
    setError('')
    try {
      const response = await fetch(
        `${import.meta.env.VITE_API_URL || '/api'}/organizations/me/documents/${document._id}`,
        { headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } }
      )
      if (!response.ok) {
        const result = await response.json()
        throw new Error(result.error || 'Unable to download verification document.')
      }
      const objectUrl = URL.createObjectURL(await response.blob())
      const anchor = window.document.createElement('a')
      anchor.href = objectUrl
      anchor.download = document.fileName
      anchor.click()
      URL.revokeObjectURL(objectUrl)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  async function removeDocument(document) {
    if (!window.confirm(`Remove ${document.fileName}? This will require the organization to be reviewed again.`)) return
    setBusy(`remove:${document._id}`)
    setError('')
    try {
      await authenticatedRequest(`/organizations/me/documents/${document._id}`, { method: 'DELETE' })
      setRefresh((value) => value + 1)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  const linkedMedicineIds = new Set(dashboard?.organization.inventoryMedicineIds || [])
  const unlinkedMedicines = medicines.filter((item) => !linkedMedicineIds.has(item._id))

  return (
    <div className="dashboard-layout">
      <Sidebar />
      <main className="medicines-main donation-page workflow-page organization-page">
        <header className="medicines-header">
          <div>
            <p className="workflow-eyebrow">YOUR ORGANIZATION</p>
            <h1>Organization management</h1>
            <p>Register and manage your organization, verification, inventory, donations, and requests.</p>
          </div>
          {['ADMIN', 'SUPERADMIN'].includes(user?.role) &&
            <Link className="btn-small edit" to="/admin/organizations">Admin review queue</Link>}
        </header>
        <p className="donation-notice">Verification confirms only the submitted organization records reviewed by an administrator.
          It does not certify medicine safety, legal eligibility, or medical suitability.</p>
        {error && <p className="error" role="alert">{error}</p>}
        {loadError && <div className="error" role="alert">Unable to load organization settings: {loadError}
          <button type="button" className="organization-retry" onClick={() => setRefresh((value) => value + 1)}>Retry</button>
        </div>}
        {loading ? <p role="status">Loading organization profile...</p> : !loadError && (
          <>
            <section className="organization-panel">
              <h2>{organization ? 'Organization profile' : 'Register an organization'}</h2>
              {organization && (
                <div className="organization-status-row">
                  <span className={`organization-state ${organization.verificationStatus.toLowerCase()}`}>
                    Verification: {organization.verificationStatus}
                  </span>
                  <span className={`organization-state ${organization.status.toLowerCase()}`}>
                    Account: {organization.status}
                  </span>
                  {organization.verifiedBadge && <span className="organization-verified-badge">Verified organization</span>}
                  <Link to={`/trust/organizations/${organization._id}`}>View organization trust profile</Link>
                </div>
              )}
              {organization?.rejectionReason && <p role="alert">Review note: {organization.rejectionReason}</p>}
              <form className="organization-form" onSubmit={saveProfile}>
                <label>Organization name
                  <input required minLength="2" maxLength="160" value={form.name}
                    onChange={(event) => setField('name', event.target.value)} />
                </label>
                <label>Organization type
                  <select value={form.type} onChange={(event) => setField('type', event.target.value)}>
                    {typeOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <label>Registration number
                  <input required minLength="2" maxLength="100" value={form.registrationNumber}
                    onChange={(event) => setField('registrationNumber', event.target.value)} />
                </label>
                <label>Contact email
                  <input required type="email" maxLength="254" value={form.contactEmail}
                    onChange={(event) => setField('contactEmail', event.target.value)} />
                </label>
                <label>Contact phone
                  <input maxLength="40" value={form.contactPhone}
                    onChange={(event) => setField('contactPhone', event.target.value)} />
                </label>
                <label>Street
                  <input maxLength="200" value={form.address.street}
                    onChange={(event) => setAddressField('street', event.target.value)} />
                </label>
                <label>City
                  <input required maxLength="100" value={form.address.city}
                    onChange={(event) => setAddressField('city', event.target.value)} />
                </label>
                <label>Region / state
                  <input maxLength="100" value={form.address.region}
                    onChange={(event) => setAddressField('region', event.target.value)} />
                </label>
                <label>Postal code
                  <input maxLength="40" value={form.address.postalCode}
                    onChange={(event) => setAddressField('postalCode', event.target.value)} />
                </label>
                <label>Country
                  <input required maxLength="100" value={form.address.country}
                    onChange={(event) => setAddressField('country', event.target.value)} />
                </label>
                <label className="organization-description">Description
                  <textarea rows="3" maxLength="2000" value={form.description}
                    onChange={(event) => setField('description', event.target.value)} />
                </label>
                <button className="btn-add-medicine" type="submit" disabled={Boolean(busy)}>
                  {busy === 'profile' ? 'Saving...' : organization ? 'Save organization settings' : 'Register organization'}
                </button>
              </form>
            </section>

            {organization && dashboard && (
              <>
                <section className="organization-panel">
                  <div className="organization-section-heading">
                    <div><h2>Verification documents</h2>
                      <p>Private files are stored in the application database and are only available to you and authorized administrators. PDF, JPEG, or PNG; max 5 MB each, up to 5 documents.</p>
                    </div>
                    <label className="btn-small edit organization-upload">
                      {busy === 'document' ? 'Uploading...' : 'Submit document'}
                      <input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                        disabled={Boolean(busy) || organization.status !== 'Active' ||
                          organization.verificationDocuments.length >= 5}
                        onChange={uploadDocument} />
                    </label>
                  </div>
                  {organization.verificationDocuments.length === 0 ? <p>No verification documents submitted.</p> : (
                    <ul className="organization-document-list">
                      {organization.verificationDocuments.map((document) => (
                        <li key={document._id}>
                          <span>{document.fileName} · {(document.size / 1024).toFixed(0)} KB · {new Date(document.uploadedAt).toLocaleDateString()}</span>
                          <button type="button" className="btn-small edit" disabled={Boolean(busy)}
                            onClick={() => downloadDocument(document)}>
                            {busy === `download:${document._id}` ? 'Downloading...' : 'Download'}
                          </button>
                          <button type="button" className="btn-small delete" disabled={Boolean(busy)}
                            onClick={() => removeDocument(document)}>
                            {busy === `remove:${document._id}` ? 'Removing...' : 'Remove'}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {organization.verificationStatus !== 'Verified' &&
                    <p className="organization-hint">Submit documents for administrator review. Changes to the organization name, type, or registration number require re-verification.</p>}
                </section>

                <section className="organization-panel">
                  <div className="organization-section-heading">
                    <div><h2>Organization inventory</h2>
                      <p>Link medicines from your own inventory. Only linked items may be published as organization donations.</p>
                    </div>
                    <div className="organization-add-inventory">
                      <select aria-label="Medicine to add" value={medicineId} disabled={!unlinkedMedicines.length || Boolean(busy)}
                        onChange={(event) => setMedicineId(event.target.value)}>
                        <option value="">Select your inventory</option>
                        {unlinkedMedicines.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
                      </select>
                      <button type="button" disabled={!medicineId || Boolean(busy)}
                        onClick={() => changeInventory('add', medicineId)}>Add inventory</button>
                    </div>
                  </div>
                  {dashboard.inventory.length === 0 ? <p>No inventory linked to this organization.</p> : (
                    <div className="organization-table-wrap" role="region" aria-label="Organization inventory" tabIndex={0}><table className="organization-table">
                      <thead><tr><th>Medicine</th><th>Stock</th><th>Expiry</th><th /></tr></thead>
                      <tbody>{dashboard.inventory.map((item) => (
                        <tr key={item._id}>
                          <td>{item.name} {item.strength}</td>
                          <td>{item.quantity}</td>
                          <td>{new Date(item.expiryDate).toLocaleDateString(undefined, { timeZone: 'UTC' })}</td>
                          <td>
                            <Link to={`/medicines/${item._id}`}>View</Link>
                            <button type="button" disabled={Boolean(busy)}
                              onClick={() => changeInventory('remove', item._id)}>Unlink</button>
                          </td>
                        </tr>
                      ))}</tbody>
                    </table></div>
                  )}
                </section>

                <section className="organization-panel">
                  <div className="organization-section-heading">
                    <div><h2>Organization donations</h2><p>Only listings created with this verified organization are shown.</p></div>
                    <Link className="btn-small edit" to="/donations/new">Create donation</Link>
                  </div>
                  {dashboard.donations.length === 0 ? <p>No organization donations yet.</p> : (
                    <ul className="organization-list">
                      {dashboard.donations.map((item) => (
                        <li key={item._id}>
                          <Link to={`/donations/${item._id}`}>{item.medicineName}</Link>
                          <span>{item.quantity} unit(s) · {item.status}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="organization-panel">
                  <div className="organization-section-heading">
                    <div><h2>Organization requests</h2><p>Requests received for organization donation listings.</p></div>
                    <Link className="btn-small edit" to="/requests?scope=incoming">Manage requests</Link>
                  </div>
                  {dashboard.requests.length === 0 ? <p>No organization requests yet.</p> : (
                    <ul className="organization-list">
                      {dashboard.requests.map((item) => (
                        <li key={item._id}>
                          <span>{item.medicineName} · {item.quantity} unit(s)</span>
                          <span>{item.status} · <Link to="/requests?scope=incoming">View requests</Link></span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </>
            )}
          </>
        )}
      </main>
    </div>
  )
}
