import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Sidebar } from '../components/Sidebar'
import '../styles/Scanner.css'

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

  const loadHistory = useCallback(async () => {
    setLoading(true)
    try {
      const token = localStorage.getItem('accessToken')
      const res = await fetch('/api/scanner/history', {
        headers: { Authorization: `Bearer ${token}` },
      })

      if (res.ok) {
        const data = await res.json()
        setScanHistory(data)
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (step === 'history') {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      loadHistory()
    }
  }, [step, loadHistory])

  async function handleImageUpload(e) {
    const file = e.target.files?.[0]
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
          <h1>📸 Medicine Scanner</h1>
          <p>Scan or upload medicine images to extract information automatically</p>
        </div>

        <div className="scanner-container">
          {error && <div className="alert alert-error">{error}</div>}
          {warnings.map((warning) => (
            <div key={warning} className="alert alert-warning" role="status">{warning}</div>
          ))}

          {step === 'upload' && (
            <div className="scanner-upload">
              <div className="upload-box">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageUpload}
                  disabled={loading}
                  className="file-input"
                  id="medicineImage"
                />
                <label htmlFor="medicineImage" className="upload-label">
                  <div className="upload-icon">📷</div>
                  <h3>Upload Medicine Image</h3>
                  <p>Click to select or drag & drop</p>
                  <p className="file-info">JPG, PNG, WebP • Max 10MB</p>
                </label>
              </div>

              <div className="scanner-actions">
                <button
                  type="button"
                  onClick={() => setStep('history')}
                  className="btn-secondary"
                >
                  📋 Scan History
                </button>
              </div>
            </div>
          )}

          {step === 'review' && (
            <div className="scanner-review">
              <div className="review-image">
                {imagePreview && <img src={imagePreview} alt="Medicine" />}
              </div>

              <div className="review-data">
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
                    {showOCR ? '🔍 Hide OCR' : '🔍 Show OCR'}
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
                    <label>Medicine Name *</label>
                    <input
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
                      <label>Generic Name</label>
                      <input
                        type="text"
                        name="genericName"
                        value={correctedData?.genericName || ''}
                        onChange={handleDataChange}
                      />
                    </div>
                    <div className="form-group">
                      <label>Strength</label>
                      <input
                        type="text"
                        name="strength"
                        value={correctedData?.strength || ''}
                        onChange={handleDataChange}
                      />
                    </div>
                  </div>

                  <div className="form-row">
                    <div className="form-group">
                      <label>Manufacturer</label>
                      <input
                        type="text"
                        name="manufacturer"
                        value={correctedData?.manufacturer || ''}
                        onChange={handleDataChange}
                      />
                    </div>
                    <div className="form-group">
                      <label>Batch Number</label>
                      <input
                        type="text"
                        name="batchNumber"
                        value={correctedData?.batchNumber || ''}
                        onChange={handleDataChange}
                      />
                    </div>
                  </div>

                  <div className="form-row">
                    <div className="form-group">
                      <label>Expiry Date</label>
                      <small>Month/year labels use the last day of the month. Verify against the pack.</small>
                      <input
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
                      <label>Form</label>
                      <select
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
                      <label>Quantity</label>
                      <input
                        type="number"
                        name="quantity"
                        value={correctedData?.quantity || ''}
                        onChange={handleDataChange}
                        min="0"
                      />
                    </div>
                    <div className="form-group">
                      <label>Packaging Condition</label>
                      <select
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
                  <button
                    onClick={handleSave}
                    disabled={loading || !correctedData?.name}
                    className="btn-primary"
                  >
                    💾 Save to Inventory
                  </button>
                  <button
                    onClick={handleConfirm}
                    disabled={loading}
                    className="btn-secondary"
                  >
                    ✓ Confirm & Continue Editing
                  </button>
                  <button
                    onClick={handleDiscard}
                    disabled={loading}
                    className="btn-danger"
                  >
                    ✕ Discard Scan
                  </button>
                  <button onClick={resetScanner} disabled={loading} className="btn-outline">
                    ← Back to Upload
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === 'history' && (
            <div className="scanner-history">
              <div className="history-header">
                <h2>Scan History</h2>
                <button
                  onClick={() => setStep('upload')}
                  className="btn-outline"
                >
                  ← Back to Scanner
                </button>
              </div>

              {scanHistory.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon">📭</div>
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
