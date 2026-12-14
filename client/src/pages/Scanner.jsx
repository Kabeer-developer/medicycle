import { useState, useEffect, useCallback, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Camera, Check, ClipboardList, FileSearch, ImagePlus, Save, ScanLine, Trash2 } from 'lucide-react'
import { Sidebar } from '../components/Sidebar'
import { Button } from '../components/Button'
import { ScannerCamera } from '../components/ScannerCamera'

export function Scanner() {
  const navigate = useNavigate()
  const [step, setStep] = useState('upload') // upload, processing, review, history
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [imagePreview, setImagePreview] = useState('')
  const [scannerId, setScannerId] = useState('')
  const [correctedData, setCorrectedData] = useState(null)
  const [confidence, setConfidence] = useState(0)
  const [scanHistory, setScanHistory] = useState([])
  const [ocrText, setOcrText] = useState('') // Store OCR text for debugging
  const [showOCR, setShowOCR] = useState(false) // Toggle OCR text visibility
  const [warnings, setWarnings] = useState([])
  const [cameraOpen, setCameraOpen] = useState(false)
  const cameraButtonRef = useRef(null)

  const loadHistory = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const token = localStorage.getItem('accessToken')
      const res = await fetch('/api/scanner/history', {
        headers: { Authorization: `Bearer ${token}` },
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || 'Unable to load scan history')
      }
      const data = await res.json()
      setScanHistory(data)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => () => {
    if (imagePreview) URL.revokeObjectURL(imagePreview)
  }, [imagePreview])

  useEffect(() => {
    if (step === 'history') {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      loadHistory()
    }
  }, [step, loadHistory])

  async function scanImage(file) {
    if (!file) return

    if (!file.type.startsWith('image/')) {
      setError('Please upload a valid image file')
      return
    }

    if (file.size > 10 * 1024 * 1024) {
      setError('Image size must be less than 10MB')
      return
    }

    setError('')
    setWarnings([])
    setLoading(true)

    try {
      const preview = URL.createObjectURL(file)
      setImagePreview(preview)

      const formData = new FormData()
      formData.append('image', file)

      const token = localStorage.getItem('accessToken')
      const res = await fetch('/api/scanner/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || 'Upload failed')
      }

      const data = await res.json()
      setScannerId(data.scannerId)
      setCorrectedData(data.extractedData)
      setConfidence(data.confidence)
      setOcrText(data.ocrText) // Store OCR text
      setWarnings(data.warnings || [])
      setShowOCR(false)
      setStep('review')
    } catch (err) {
      setError(err.message)
      setImagePreview('')
    } finally {
      setLoading(false)
    }
  }

  function handleImageUpload(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) setCameraOpen(false)
    scanImage(file)
  }

  function closeCamera() {
    setCameraOpen(false)
    requestAnimationFrame(() => cameraButtonRef.current?.focus())
  }

  function handleDataChange(e) {
    const { name, value } = e.target
    setCorrectedData((prev) => ({
      ...prev,
      [name]: value,
    }))
  }

  async function handleConfirm() {
    if (!scannerId) return

    setLoading(true)
    try {
      const token = localStorage.getItem('accessToken')
      const res = await fetch(`/api/scanner/${scannerId}`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          correctedData,
          action: 'confirm',
        }),
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || 'Confirmation failed')
      }

      setStep('review')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function handleSave() {
    if (!scannerId || !correctedData) return

    setLoading(true)
    try {
      const token = localStorage.getItem('accessToken')
      const res = await fetch(`/api/scanner/${scannerId}`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          correctedData,
          action: 'save',
        }),
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || 'Save failed')
      }

      const data = await res.json()
      navigate(`/medicines/${data.medicineId}`)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function handleDiscard() {
    if (!scannerId) return

    if (!window.confirm('Are you sure you want to discard this scan?')) return

    setLoading(true)
    try {
      const token = localStorage.getItem('accessToken')
      const res = await fetch(`/api/scanner/${scannerId}`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'discard',
        }),
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || 'Discard failed')
      }

      resetScanner()
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  function resetScanner() {
    setStep('upload')
    setCameraOpen(false)
    setImagePreview('')
    setScannerId('')
    setCorrectedData(null)
    setError('')
    setWarnings([])
    setOcrText('')
    setShowOCR(false)
  }

  const getConfidenceColor = (conf) => {
    if (conf >= 0.8) return 'high'
    if (conf >= 0.5) return 'medium'
    return 'low'
  }

  return (
    <div className="dashboard-layout">
      <Sidebar />

      <main className="scanner-main">
        <div className="scanner-header">
          <p className="scanner-eyebrow">YOUR INVENTORY</p>
          <h1>Medicine scanner</h1>
          <p>Turn a clear package photo into an inventory record.</p>
        </div>

        <div className="scanner-container">
          {error && <div className="alert alert-error" role="alert">{error}</div>}
          {warnings.map((warning) => (
            <div key={warning} className="alert alert-warning" role="status">{warning}</div>
          ))}

          {step === 'upload' && (
            <div className="scanner-upload">
              <div className="upload-box mc-card">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageUpload}
                  disabled={loading}
                  className="file-input"
                  id="medicineImage"
                  aria-label="Upload medicine image"
                />
                <label htmlFor="medicineImage" className={`upload-label${loading ? ' is-processing' : ''}`}>
                  <span className="upload-icon"><ImagePlus size={27} aria-hidden="true" /></span>
                  {loading ? (
                    <span role="status" className="upload-processing">Reading your image...</span>
                  ) : (
                    <>
                      <span className="upload-kicker">SCAN YOUR MEDICINE</span>
                      <h2>Start with a clear photo</h2>
                      <p>Choose an image of the medicine package.</p>
                      <span className="upload-choose">Choose an image</span>
                      <p className="file-info">JPG, PNG, WebP · Up to 10 MB</p>
                    </>
                  )}
                </label>
              </div>
              {cameraOpen ? <ScannerCamera onClose={closeCamera} onCapture={(file) => {
                setCameraOpen(false)
                scanImage(file)
              }} /> : (
                <Button ref={cameraButtonRef} variant="secondary" disabled={loading} onClick={() => {
                  setError('')
                  setCameraOpen(true)
                }}><Camera size={17} aria-hidden="true" /> Open camera</Button>
              )}
              <p className="scanner-safety"><ScanLine size={17} aria-hidden="true" /> Always check extracted details against the package before saving.</p>
              <div className="scanner-actions">
                <Button
                  onClick={() => { setCameraOpen(false); setStep('history') }}
                  disabled={loading}
                >
                  <ClipboardList size={17} aria-hidden="true" /> Scan history
                </Button>
              </div>
            </div>
          )}

          {step === 'review' && (
            <div className="scanner-review mc-card">
              <div className="review-image">
                {imagePreview && <img src={imagePreview} alt="Medicine" />}
              </div>

              <div className="review-data">
                <div className="review-heading">
                  <p className="scanner-eyebrow">REVIEW YOUR SCAN</p>
                  <h2>Check the details</h2>
                  <p>Compare every field with the package before saving.</p>
                </div>
                <div className="confidence-badge">
                  <div className={`confidence ${getConfidenceColor(confidence)}`}>
                    Confidence: {Math.round(confidence * 100)}%
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowOCR(!showOCR)}
                    className="btn-text"
                    title="View extracted OCR text"
                  >
                    <FileSearch size={16} aria-hidden="true" /> {showOCR ? 'Hide extracted text' : 'Show extracted text'}
                  </button>
                </div>

                {showOCR && (
                  <div className="ocr-text-box">
                    <h4>Extracted OCR Text</h4>
                    <pre>{ocrText}</pre>
                  </div>
                )}

                <form className="review-form">
                  <div className="form-group">
                    <label htmlFor="scan-name">Medicine Name *</label>
                    <input
                      id="scan-name"
                      className="mc-field"
                      type="text"
                      name="name"
                      value={correctedData?.name || ''}
                      onChange={handleDataChange}
                      placeholder="e.g., Aspirin"
                      required
                    />
                  </div>

                  <div className="form-row">
                    <div className="form-group">
                      <label htmlFor="scan-generic">Generic Name</label>
                      <input
                        id="scan-generic"
                        className="mc-field"
                        type="text"
                        name="genericName"
                        value={correctedData?.genericName || ''}
                        onChange={handleDataChange}
                      />
                    </div>
                    <div className="form-group">
                      <label htmlFor="scan-strength">Strength</label>
                      <input
                        id="scan-strength"
                        className="mc-field"
                        type="text"
                        name="strength"
                        value={correctedData?.strength || ''}
                        onChange={handleDataChange}
                      />
                    </div>
                  </div>

                  <div className="form-row">
                    <div className="form-group">
                      <label htmlFor="scan-manufacturer">Manufacturer</label>
                      <input
                        id="scan-manufacturer"
                        className="mc-field"
                        type="text"
                        name="manufacturer"
                        value={correctedData?.manufacturer || ''}
                        onChange={handleDataChange}
                      />
                    </div>
                    <div className="form-group">
                      <label htmlFor="scan-batch">Batch Number</label>
                      <input
                        id="scan-batch"
                        className="mc-field"
                        type="text"
                        name="batchNumber"
                        value={correctedData?.batchNumber || ''}
                        onChange={handleDataChange}
                      />
                    </div>
                  </div>

                  <div className="form-row">
                    <div className="form-group">
                      <label htmlFor="scan-expiry">Expiry Date</label>
                      <small id="scan-expiry-help">Month/year labels use the last day of the month. Verify against the pack.</small>
                      <input
                        id="scan-expiry"
                        className="mc-field"
                        aria-describedby="scan-expiry-help"
                        type="date"
                        name="expiryDate"
                        value={
                          correctedData?.expiryDate
                            ? correctedData.expiryDate.split('T')[0]
                            : ''
                        }
                        onChange={handleDataChange}
                      />
                    </div>
                    <div className="form-group">
                      <label htmlFor="scan-form">Form</label>
                      <select
                        id="scan-form"
                        className="mc-field"
                        name="form"
                        value={correctedData?.form || ''}
                        onChange={handleDataChange}
                      >
                        <option value="">Select form if known</option>
                        <option value="Tablet">Tablet</option>
                        <option value="Capsule">Capsule</option>
                        <option value="Liquid">Liquid</option>
                        <option value="Injection">Injection</option>
                        <option value="Topical">Topical</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                  </div>

                  <div className="form-row">
                    <div className="form-group">
                      <label htmlFor="scan-quantity">Quantity</label>
                      <input
                        id="scan-quantity"
                        className="mc-field"
                        type="number"
                        name="quantity"
                        value={correctedData?.quantity || ''}
                        onChange={handleDataChange}
                        min="0"
                      />
                    </div>
                    <div className="form-group">
                      <label htmlFor="scan-packaging">Packaging Condition</label>
                      <select
                        id="scan-packaging"
                        className="mc-field"
                        name="packagingCondition"
                        value={correctedData?.packagingCondition || 'Sealed'}
                        onChange={handleDataChange}
                      >
                        <option value="Sealed">Sealed</option>
                        <option value="Open">Open</option>
                        <option value="Damaged">Damaged</option>
                      </select>
                    </div>
                  </div>
                </form>

                <div className="review-actions">
                  <Button
                    onClick={handleSave}
                    disabled={loading || !correctedData?.name}
                    variant="primary"
                  >
                    <Save size={17} aria-hidden="true" /> Save to inventory
                  </Button>
                  <Button
                    onClick={handleConfirm}
                    disabled={loading}
                  >
                    <Check size={17} aria-hidden="true" /> Confirm &amp; continue editing
                  </Button>
                  <Button
                    onClick={handleDiscard}
                    disabled={loading}
                    variant="danger"
                  >
                    <Trash2 size={17} aria-hidden="true" /> Discard scan
                  </Button>
                  <Button onClick={resetScanner} disabled={loading} variant="ghost">
                    <ArrowLeft size={17} aria-hidden="true" /> Back to upload
                  </Button>
                </div>
              </div>
            </div>
          )}

          {step === 'history' && (
            <div className="scanner-history mc-card">
              <div className="history-header">
                <h2>Scan History</h2>
                <Button
                  onClick={() => setStep('upload')}
                  variant="ghost"
                >
                  <ArrowLeft size={17} aria-hidden="true" /> Back to scanner
                </Button>
              </div>

              {loading ? <p role="status">Loading scan history...</p> : error ? null : scanHistory.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon"><ClipboardList size={26} aria-hidden="true" /></div>
                  <h3>No scans yet</h3>
                  <p>Start by uploading a medicine image to build your scan history.</p>
                </div>
              ) : (
                <div className="history-grid">
                  {scanHistory.map((scan) => (
                    <div key={scan._id} className="history-card">
                      <img src={scan.imageUrl} alt="Scanned medicine" />
                      <div className="card-info">
                        <h4>{scan.extractedData?.name || 'Unknown'}</h4>
                        <p className="card-status">{scan.status}</p>
                        <p className="card-date">
                          {new Date(scan.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
