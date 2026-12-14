import { useEffect, useRef, useState } from 'react'
import { Camera, X } from 'lucide-react'
import { Button } from './Button'

export function ScannerCamera({ onCapture, onClose }) {
  const videoRef = useRef(null)
  const activeRef = useRef(false)
  const [ready, setReady] = useState(false)
  const [capturing, setCapturing] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let stream
    let active = true
    activeRef.current = true
    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Camera access is unavailable. Use HTTPS or choose an image instead.')
        }
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
        if (!active) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        videoRef.current.srcObject = stream
      } catch (err) {
        if (active) setError(`Unable to start camera: ${err.message}`)
      }
    }
    start()
    return () => {
      active = false
      activeRef.current = false
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [])

  function capture() {
    const video = videoRef.current
    if (!video?.videoWidth || !video.videoHeight) {
      setError('Camera preview is not ready. Try again.')
      return
    }
    setError('')
    setCapturing(true)
    try {
      const canvas = document.createElement('canvas')
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Image capture is unavailable.')
      context.drawImage(video, 0, 0)
      canvas.toBlob((blob) => {
        if (!activeRef.current) return
        setCapturing(false)
        const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
        if (!blob || !extensions[blob.type]) {
          setError('Unable to capture an image. Try again or choose an image.')
          return
        }
        const extension = extensions[blob.type]
        onCapture(new File([blob], `medicine-capture.${extension}`, { type: blob.type }))
      }, 'image/jpeg', 0.9)
    } catch (err) {
      setCapturing(false)
      setError(`Unable to capture an image: ${err.message}`)
    }
  }

  return (
    <section className="scanner-camera mc-card" aria-labelledby="scanner-camera-title">
      <div className="scanner-camera-heading">
        <div><h2 id="scanner-camera-title">Camera preview</h2><p>Fit the medicine label in the frame and keep it in focus.</p></div>
        <Button onClick={onClose}><X size={17} aria-hidden="true" /> Close camera</Button>
      </div>
      <video ref={videoRef} autoPlay muted playsInline aria-label="Medicine label camera preview"
        onCanPlay={() => setReady(true)}
        onEnded={() => { setReady(false); setError('Camera stopped. Close the camera and try again.') }} />
      {!ready && !error && <p role="status">Starting camera...</p>}
      {error && <p className="mc-alert mc-alert--error" role="alert">{error}</p>}
      <Button variant="primary" onClick={capture} disabled={!ready || capturing}>
        <Camera size={17} aria-hidden="true" /> {capturing ? 'Capturing...' : 'Capture and scan'}
      </Button>
    </section>
  )
}
