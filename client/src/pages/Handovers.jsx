import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Sidebar } from '../components/Sidebar'
import { authenticatedRequest } from '../api'
import '../styles/MedicinesList.css'
import '../styles/DonationMarketplace.css'
import '../styles/Handovers.css'

const scopes = [['all', 'All handovers'], ['incoming', 'You receive'], ['outgoing', 'You donate']]

function HandoverCard({ handover, qrPayload, busy, onRefreshQr, onScan, onConfirm, onReceive, onSubmitReview }) {
  const videoRef = useRef(null)
  const controlsRef = useRef(null)
  const scanningRef = useRef(false)
  const cameraAttemptRef = useRef(0)
  const [qrImage, setQrImage] = useState(null)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [expiredQrPayload, setExpiredQrPayload] = useState('')
  const [rating, setRating] = useState('5')
  const [tags, setTags] = useState([])
  const [comment, setComment] = useState('')
  const showQr = Boolean(qrPayload && qrImage?.payload === qrPayload && expiredQrPayload !== qrPayload)

  useEffect(() => {
    if (!qrPayload) return undefined
    let active = true
    import('qrcode').then(({ default: QRCode }) =>
      QRCode.toDataURL(qrPayload, { errorCorrectionLevel: 'H', margin: 2, width: 280 })
    )
      .then((image) => { if (active) setQrImage({ payload: qrPayload, image }) })
      .catch((error) => { if (active) setCameraError(`QR code could not be generated: ${error.message}`) })
    return () => { active = false }
  }, [qrPayload])

  useEffect(() => {
    if (!qrPayload) return undefined
    const delay = Math.max(0, new Date(handover.qrExpiresAt).getTime() - Date.now())
    const timeout = setTimeout(() => setExpiredQrPayload(qrPayload), delay)
    return () => clearTimeout(timeout)
  }, [qrPayload, handover.qrExpiresAt])

  useEffect(() => () => {
    cameraAttemptRef.current += 1
    controlsRef.current?.stop()
  }, [])

  async function startCamera() {
    const attempt = ++cameraAttemptRef.current
    setCameraError('')
    scanningRef.current = false
    setCameraOpen(true)
    try {
      await new Promise((resolve) => requestAnimationFrame(resolve))
      if (attempt !== cameraAttemptRef.current) return
      if (!videoRef.current) throw new Error('Camera preview is unavailable.')
      const { BrowserQRCodeReader } = await import('@zxing/browser')
      if (attempt !== cameraAttemptRef.current) return
      const reader = new BrowserQRCodeReader()
      const controls = await reader.decodeFromVideoDevice(undefined, videoRef.current, (result) => {
        if (!result || scanningRef.current || attempt !== cameraAttemptRef.current) return
        scanningRef.current = true
        cameraAttemptRef.current += 1
        controlsRef.current?.stop()
        controlsRef.current = null
        setCameraOpen(false)
        onScan(handover._id, result.getText())
      })
      if (attempt !== cameraAttemptRef.current) controls.stop()
      else controlsRef.current = controls
    } catch (error) {
      if (attempt === cameraAttemptRef.current) {
        setCameraOpen(false)
        setCameraError(`Camera could not start: ${error.message}`)
      }
    }
  }

  function stopCamera() {
    cameraAttemptRef.current += 1
    controlsRef.current?.stop()
    controlsRef.current = null
    setCameraOpen(false)
  }

  async function submitReview(event) {
    event.preventDefault()
    const submitted = await onSubmitReview(handover._id, {
      rating: Number(rating), tags, comment,
    })
    if (submitted) {
      setTags([])
      setComment('')
    }
  }

  return (
    <article className="donation-detail handover-card">
      <header className="medicines-header">
        <h2>{handover.medicine.name}</h2>
        <span className={`donation-status ${handover.status.toLowerCase()}`}>{handover.status}</span>
      </header>
      <p>{[handover.medicine.genericName, handover.medicine.strength, handover.medicine.form].filter(Boolean).join(' | ')}</p>
      <p><strong>{handover.quantity} unit(s)</strong> | Donor: {handover.donor.displayName} | Recipient: {handover.recipient.displayName}</p>
      <div className="donation-actions">
        <Link to={`/trust/users/${handover.donor._id}`}>Donor trust profile</Link>
        <Link to={`/trust/users/${handover.recipient._id}`}>Recipient trust profile</Link>
      </div>
      <p>Initiated {new Date(handover.initiatedAt).toLocaleString()}.
        {handover.status !== 'Completed' && handover.status !== 'Expired' &&
          ` Handover expires ${new Date(handover.expiresAt).toLocaleString()}.`}
        {handover.completedAt && ` Completed ${new Date(handover.completedAt).toLocaleString()}.`}
      </p>
      <p>QR tokens are single-use and expire after five minutes. Both participants must confirm before inventory is deducted.</p>

      {showQr && (
        <div className="handover-qr">
          <img src={qrImage.image} alt={`Single-use QR code for ${handover.medicine.name} handover`} />
          <p>Show this code to the requesting recipient to scan. Do not send or save it for later use.</p>
          <button type="button" disabled={Boolean(busy)} onClick={() => onRefreshQr(handover._id)}>Generate a fresh QR code</button>
        </div>
      )}
      {!showQr && handover.canRefreshQr && (
        <button type="button" disabled={Boolean(busy)} onClick={() => onRefreshQr(handover._id)}>
          {busy ? 'Generating...' : 'Generate handover QR code'}
        </button>
      )}
      {handover.canScan && !cameraOpen && (
        <button type="button" disabled={Boolean(busy)} onClick={startCamera}>Scan donor QR code</button>
      )}
      {handover.status === 'Initiated' && !handover.canScan && !handover.canRefreshQr && (
        <p>The QR token expired. Ask the donor to generate a fresh code.</p>
      )}
      {cameraOpen && (
        <div className="handover-camera">
          <video ref={videoRef} autoPlay muted playsInline aria-label="Camera scanning handover QR code" />
          <button type="button" onClick={stopCamera}>Stop camera</button>
        </div>
      )}
      {handover.canConfirm && (
        <button type="button" disabled={Boolean(busy)} onClick={() => onConfirm(handover._id)}>
          {busy ? 'Confirming...' : 'Confirm medicine handover'}
        </button>
      )}
      {handover.canReceive && (
        <button type="button" disabled={Boolean(busy)} onClick={() => onReceive(handover._id)}>
          {busy ? 'Recording...' : 'Confirm receipt and complete donation'}
        </button>
      )}
      {handover.status === 'Completed' && (
        <section className="trust-review-form">
          <h3>Review this completed handover</h3>
          <p>Reviews are anonymous to the public and published only after moderation. Do not include health, medicine, contact, or other personal information.</p>
          {handover.reviewStatus ? (
            <p role="status">Your review is {handover.reviewStatus.toLowerCase()}.
              {handover.reviewModerationReason && ` Moderator note: ${handover.reviewModerationReason}`}</p>
          ) : (
            <form onSubmit={submitReview}>
              <p>Reviewing: {handover.reviewTarget?.type === 'Organization' ? 'the listed organization' : 'the other participant'}.</p>
              <label>Rating
                <select value={rating} onChange={(event) => setRating(event.target.value)}>
                  {[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} / 5</option>)}
                </select>
              </label>
              <fieldset>
                <legend>Optional tags (up to 3)</legend>
                {['Communication', 'Punctuality', 'Respectful'].map((tag) => (
                  <label key={tag}>
                    <input type="checkbox" checked={tags.includes(tag)}
                      disabled={!tags.includes(tag) && tags.length >= 3}
                      onChange={(event) => setTags((current) => event.target.checked
                        ? [...current, tag]
                        : current.filter((value) => value !== tag))} />
                    {tag}
                  </label>
                ))}
              </fieldset>
              <label>Optional comment (max 500 characters)
                <textarea rows="3" maxLength={500} value={comment} onChange={(event) => setComment(event.target.value)} />
              </label>
              <button type="submit" disabled={Boolean(busy)}>
                {busy === handover._id ? 'Submitting...' : 'Submit review'}
              </button>
            </form>
          )}
        </section>
      )}
      {cameraError && <p className="error" role="alert">{cameraError}</p>}

      <h3>Handover timeline</h3>
      <ol className="request-history">{handover.history.map((item, index) => (
        <li key={`${item.action}-${item.createdAt}-${index}`}>
          {item.action} by {item.actor} — {new Date(item.createdAt).toLocaleString()}
        </li>
      ))}</ol>
      <div className="donation-actions">
        <Link to="/requests">Request #{handover.requestId.slice(-6)}</Link>
        <Link to={`/reservations?scope=${handover.canConfirm || handover.status === 'Initiated' ? 'incoming' : 'outgoing'}`}>Reservation details</Link>
      </div>
    </article>
  )
}

export function Handovers() {
  const [params, setParams] = useSearchParams()
  const scope = scopes.some(([key]) => key === params.get('scope')) ? params.get('scope') : 'all'
  const reservationId = params.get('reservation') || ''
  const [data, setData] = useState(null)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [qrPayloads, setQrPayloads] = useState({})

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    async function load() {
      setLoading(true)
      setError('')
      setLoadError('')
      try {
        const result = await authenticatedRequest(`/handovers?scope=${scope}&page=${page}`, { signal: controller.signal })
        if (active) setData(result)
      } catch (err) {
        if (active && err.name !== 'AbortError') setLoadError(err.message)
      } finally { if (active) setLoading(false) }
    }
    load()
    return () => { active = false; controller.abort() }
  }, [scope, page, refresh])

  function changeScope(next) {
    setPage(1)
    setQrPayloads({})
    setParams({ scope: next }, { replace: true })
  }

  function updateAfterAction() {
    window.dispatchEvent(new Event('reservation-updated'))
    window.dispatchEvent(new Event('request-updated'))
    setRefresh((value) => value + 1)
  }

  async function initiate() {
    setBusy('initiate')
    setError('')
    try {
      const result = await authenticatedRequest('/handovers', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reservationId }),
      })
      setQrPayloads((current) => ({ ...current, [result.handover._id]: result.qrPayload }))
      const next = new URLSearchParams(params)
      next.delete('reservation')
      setParams(next, { replace: true })
      updateAfterAction()
    } catch (err) { setError(err.message) } finally { setBusy('') }
  }

  async function refreshQr(handoverId) {
    setBusy(handoverId)
    setError('')
    try {
      const result = await authenticatedRequest(`/handovers/${handoverId}/qr`, { method: 'POST' })
      setQrPayloads((current) => ({ ...current, [handoverId]: result.qrPayload }))
      updateAfterAction()
    } catch (err) { setError(err.message) } finally { setBusy('') }
  }

  async function scan(handoverId, rawText) {
    setBusy(handoverId)
    setError('')
    try {
      const payload = JSON.parse(rawText)
      if (!payload || typeof payload.handoverId !== 'string' || typeof payload.token !== 'string') {
        throw new Error('This is not a MediCycle handover QR code.')
      }
      if (payload.handoverId !== handoverId) throw new Error('The scanned QR code belongs to a different handover.')
      await authenticatedRequest(`/handovers/${handoverId}/scan`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: payload.token }),
      })
      setQrPayloads((current) => Object.fromEntries(
        Object.entries(current).filter(([id]) => id !== handoverId)
      ))
      updateAfterAction()
    } catch (err) {
      setError(err instanceof SyntaxError ? 'The scanned QR code is not valid MediCycle handover data.' : err.message)
    } finally { setBusy('') }
  }

  async function act(handoverId, action) {
    setBusy(handoverId)
    setError('')
    try {
      await authenticatedRequest(`/handovers/${handoverId}/${action}`, { method: 'POST' })
      updateAfterAction()
    } catch (err) { setError(err.message) } finally { setBusy('') }
  }

  async function submitReview(handoverId, review) {
    setBusy(handoverId)
    setError('')
    try {
      await authenticatedRequest('/trust/reviews', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ handoverId, ...review }),
      })
      updateAfterAction()
      return true
    } catch (err) {
      setError(err.message)
      return false
    } finally { setBusy('') }
  }

  return (
    <div className="dashboard-layout">
      <Sidebar />
      <main className="medicines-main donation-page workflow-page">
        <header className="medicines-header">
          <div><p className="workflow-eyebrow">YOUR DONATIONS</p><h1>Donation Handovers</h1><p>Confirm a physical donation using a short-lived, single-use QR code.</p></div>
          <Link className="btn-small edit" to="/reservations">Reservations</Link>
        </header>
        <p className="donation-notice">Only the donor and the requesting recipient can act on a handover. The recipient scans the QR, the donor confirms, then the recipient confirms receipt. Inventory is deducted only once at completion; the QR token is never included in handover history.</p>
        {reservationId && (
          <section className="donation-detail">
            <h2>Start handover</h2>
            <p>Create a handover for the active reservation. The QR token expires after five minutes.</p>
            <button type="button" disabled={Boolean(busy)} onClick={initiate}>
              {busy === 'initiate' ? 'Starting...' : 'Initiate secure handover'}
            </button>
          </section>
        )}
        <div className="donation-tabs" aria-label="Handover views">
          {scopes.map(([key, label]) => <button key={key} type="button" aria-pressed={scope === key}
            onClick={() => changeScope(key)}>{label}</button>)}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {loadError && <div className="error" role="alert">Unable to load handovers: {loadError}
          <button type="button" className="mc-button mc-button--secondary" onClick={() => setRefresh((value) => value + 1)}>Retry</button>
        </div>}
        {loading ? <p role="status">Loading handover history...</p> : !loadError && data && <>
          <p>{data.total} handover(s)</p>
          {data.handovers.length === 0 ? <div className="empty-state">
            <h2>No handovers yet</h2>
            <p>Approved requests with active reservations can be completed here.</p>
            <Link className="btn-add-medicine" to="/reservations">View reservations</Link>
          </div> : data.handovers.map((handover) => (
            <HandoverCard key={handover._id} handover={handover}
              qrPayload={qrPayloads[handover._id]} busy={busy}
              onRefreshQr={refreshQr} onScan={scan}
              onConfirm={(id) => act(id, 'confirm')}
              onReceive={(id) => act(id, 'receive')}
              onSubmitReview={submitReview} />
          ))}
          <div className="donation-actions workflow-pagination" aria-label="Handover pages">
            <button type="button" disabled={page === 1 || Boolean(busy)} onClick={() => setPage((value) => value - 1)}>Previous</button>
            <span>Page {page}</span>
            <button type="button" disabled={page * data.pageSize >= data.total || Boolean(busy)}
              onClick={() => setPage((value) => value + 1)}>Next</button>
            <button type="button" disabled={loading || Boolean(busy)} onClick={() => setRefresh((value) => value + 1)}>Refresh</button>
          </div>
        </>}
      </main>
    </div>
  )
}
