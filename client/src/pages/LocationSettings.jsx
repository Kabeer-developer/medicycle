import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Sidebar } from '../components/Sidebar'
import { authenticatedRequest } from '../api'
import { getApproximateDeviceLocation } from '../utils/location'
import '../styles/MedicinesList.css'
import '../styles/DonationMarketplace.css'

export function LocationSettings() {
  const [saved, setSaved] = useState(null)
  const [coordinates, setCoordinates] = useState({ latitude: '', longitude: '' })
  const [sharing, setSharing] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [locating, setLocating] = useState(false)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState('')
  const [refresh, setRefresh] = useState(0)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  useEffect(() => {
    let active = true
    const controller = new AbortController()
    async function load() {
      setLoading(true)
      setError('')
      setLoadError('')
      setNotice('')
      try {
        const { location } = await authenticatedRequest('/location', { signal: controller.signal })
        if (active) {
          setSaved(location)
          setSharing(location?.sharingEnabled || false)
          setCoordinates({
            latitude: location ? String(location.latitude) : '',
            longitude: location ? String(location.longitude) : '',
          })
        }
      } catch (err) {
        if (active && err.name !== 'AbortError') setLoadError(err.message)
      } finally { if (active) setLoading(false) }
    }
    load()
    return () => { active = false; controller.abort() }
  }, [refresh])

  async function locate() {
    setLocating(true)
    setError('')
    setNotice('')
    try {
      const approximate = await getApproximateDeviceLocation()
      if (mounted.current) {
        setCoordinates({ latitude: String(approximate.latitude), longitude: String(approximate.longitude) })
        setNotice('Approximate area captured. Nothing has been saved yet. Choose sharing and click Save approximate area.')
      }
    } catch (err) { if (mounted.current) setError(err.message) }
    finally { if (mounted.current) setLocating(false) }
  }

  async function save(event) {
    event.preventDefault()
    if (!coordinates.latitude.trim() || !coordinates.longitude.trim()) {
      setError('Enter both coordinates or use device location.')
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const latitude = Number(coordinates.latitude)
      const longitude = Number(coordinates.longitude)
      if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
          !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
        throw new Error('Enter latitude from -90 to 90 and longitude from -180 to 180.')
      }
      const result = await authenticatedRequest('/location', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          latitude: Number(latitude.toFixed(2)), longitude: Number(longitude.toFixed(2)),
          sharingEnabled: sharing, version: saved?.version ?? null,
        }),
      })
      if (mounted.current) {
        setSaved(result.location)
        setCoordinates({ latitude: String(result.location.latitude), longitude: String(result.location.longitude) })
        setNotice(sharing ? 'Approximate area saved and enabled for nearby donation discovery.' : 'Approximate area saved privately. Your listings are not included in nearby discovery.')
      }
    } catch (err) { if (mounted.current) setError(err.message) }
    finally { if (mounted.current) setBusy(false) }
  }

  async function stopSharing() {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await authenticatedRequest('/location/sharing', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sharingEnabled: false, version: saved.version }),
      })
      if (mounted.current) {
        setSaved(result.location)
        setSharing(false)
        setNotice('Sharing stopped. Your listings are no longer included in new nearby searches; normal browsing is unchanged.')
      }
    } catch (err) { if (mounted.current) setError(err.message) }
    finally { if (mounted.current) setBusy(false) }
  }

  async function remove() {
    if (!window.confirm('Delete your saved approximate area and disable nearby discovery for your listings?')) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await authenticatedRequest('/location', { method: 'DELETE' })
      if (mounted.current) {
        setSaved(null)
        setCoordinates({ latitude: '', longitude: '' })
        setSharing(false)
        setNotice('Saved location deleted. It will no longer be used for nearby discovery.')
      }
    } catch (err) { if (mounted.current) setError(err.message) }
    finally { if (mounted.current) setBusy(false) }
  }

  return (
    <div className="dashboard-layout"><Sidebar /><main className="medicines-main donation-page workflow-page location-page">
      <header className="medicines-header">
        <div><p className="workflow-eyebrow">YOUR ACCOUNT</p><h1>Location &amp; Privacy</h1>
          <p>Manage your approximate area and sharing preferences.</p></div>
        <Link className="btn-small edit" to="/donations">Find nearby donations</Link>
      </header>
      <p className="donation-notice">Location is optional. Coordinates are rounded to two decimal degrees
        before being sent and stored (about 1.1 km north/south, varying east/west).
        Other users receive only rounded approximate distances, never your coordinates or address.
        No external maps or geocoding service is used. Nearby distances are not route distances.
        Browser permission only allows capture; it does not save or share an area.
        Changing browser permissions does not delete a previously saved area or disable existing sharing.</p>
      {error && <p role="alert" className="error">{error}</p>}
      {loadError && <p role="alert" className="error">Unable to load current location settings: {loadError}.
        Refresh to check your saved area and sharing status.</p>}
      {notice && <p role="status" className="donation-notice">{notice}</p>}
      <button type="button" className="location-refresh" disabled={busy || locating || loading} onClick={() => setRefresh((value) => value + 1)}>Refresh saved area</button>
      {loading ? <p role="status">Loading location settings...</p> : !loadError && (
        <section className="donation-detail">
          <h2>{saved ? 'Your saved approximate area' : 'No area saved'}</h2>
          {saved && <p>Latitude {saved.latitude.toFixed(2)}, longitude {saved.longitude.toFixed(2)}.
            {' '}Discovery sharing: <strong>{saved.sharingEnabled ? 'Enabled' : 'Off'}</strong>.
            {' '}Updated {new Date(saved.updatedAt).toLocaleString()}.</p>}
          <button type="button" className="btn-small edit" disabled={busy || locating} onClick={locate}>
            {locating ? 'Requesting location permission...' : 'Use device location'}
          </button>
          <form className="safety-review-form" onSubmit={save}>
            <p>You may also enter the centre of a general area manually. Do not enter an address or patient information.</p>
            {[
              ['latitude', 'Approximate latitude', -90, 90], ['longitude', 'Approximate longitude', -180, 180],
            ].map(([field, label, min, max]) => <label key={field} htmlFor={`location-${field}`}>{label}
              <input id={`location-${field}`} type="number" step="any" min={min} max={max} required
                disabled={busy || locating} value={coordinates[field]}
                onChange={(event) => setCoordinates((current) => ({ ...current, [field]: event.target.value }))} />
            </label>)}
            <label className="donation-confirm">
              <input type="checkbox" checked={sharing} disabled={busy || locating}
                onChange={(event) => setSharing(event.target.checked)} />
              Allow my approximate area to be used to calculate distances for my donation listings.
              Leave off to save it only for my own nearby searches.
            </label>
            <button type="submit" className="btn-small edit" disabled={busy || locating}>{busy ? 'Saving...' : 'Save approximate area'}</button>
          </form>
          {saved && <div className="donation-actions">
            {saved.sharingEnabled && <button type="button" disabled={busy || locating} onClick={stopSharing}>Stop sharing now</button>}
            <button type="button" className="workflow-danger" disabled={busy || locating} onClick={remove}>Delete saved area</button>
          </div>}
        </section>
      )}
    </main></div>
  )
}
