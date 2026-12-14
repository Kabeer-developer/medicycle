import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Scanner } from './Scanner'

vi.mock('../components/Sidebar', () => ({ Sidebar: () => null }))

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: vi.fn(() => 'test-token') })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('shows processing while uploading and allows accessible correction before saving', async () => {
  let resolveUpload
  const fetchMock = vi.fn(() => new Promise((resolve) => { resolveUpload = resolve }))
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('URL', { ...URL, createObjectURL: vi.fn(() => 'blob:scan'), revokeObjectURL: vi.fn() })
  render(<MemoryRouter><Scanner /></MemoryRouter>)

  fireEvent.change(screen.getByLabelText('Upload medicine image'), {
    target: { files: [new File(['test'], 'label.png', { type: 'image/png' })] },
  })
  expect(screen.getByRole('status')).toHaveTextContent('Reading your image')

  resolveUpload({
    ok: true,
    json: async () => ({
      scannerId: 'scan-1', confidence: 0.8, ocrText: 'text', warnings: [],
      extractedData: { name: 'Example', expiryDate: '2030-12-31', form: 'Tablet' },
    }),
  })
  const name = await screen.findByLabelText('Medicine Name *')
  fireEvent.change(name, { target: { value: 'Corrected name' } })
  expect(name).toHaveValue('Corrected name')
  expect(screen.getByLabelText('Expiry Date')).toHaveAccessibleDescription(/verify against the pack/i)
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('button', { name: 'Save to inventory' })).toBeEnabled()
})

it('reports history request failures instead of showing an empty history', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: false, json: async () => ({ error: 'History unavailable' }),
  }))
  render(<MemoryRouter><Scanner /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Scan history' }))
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('History unavailable'))
})

it('captures a camera frame using the existing OCR upload and stops the camera', async () => {
  const track = { stop: vi.fn() }
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [track] }) } })
  vi.stubGlobal('URL', { ...URL, createObjectURL: vi.fn(() => 'blob:scan'), revokeObjectURL: vi.fn() })
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true, json: async () => ({ scannerId: 'scan', extractedData: { name: 'Example' }, confidence: 1, warnings: [] }),
  })
  vi.stubGlobal('fetch', fetchMock)
  const drawImage = vi.fn()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage })
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => callback(new Blob(['image'], { type: 'image/jpeg' })))
  render(<MemoryRouter><Scanner /></MemoryRouter>)

  fireEvent.click(screen.getByRole('button', { name: 'Open camera' }))
  const video = screen.getByLabelText('Medicine label camera preview')
  await waitFor(() => expect(video.srcObject).toBeTruthy())
  Object.defineProperties(video, { videoWidth: { value: 640 }, videoHeight: { value: 480 } })
  fireEvent.canPlay(video)
  fireEvent.click(screen.getByRole('button', { name: 'Capture and scan' }))

  expect(await screen.findByLabelText('Medicine Name *')).toHaveValue('Example')
  expect(drawImage).toHaveBeenCalledWith(video, 0, 0)
  expect(track.stop).toHaveBeenCalledOnce()
  expect(fetchMock).toHaveBeenCalledWith('/api/scanner/upload', expect.objectContaining({ method: 'POST' }))
  expect(fetchMock.mock.calls[0][1].body.get('image')).toMatchObject({ name: 'medicine-capture.jpg', type: 'image/jpeg' })
})

it('stops a camera that starts after the preview is closed', async () => {
  let resolveCamera
  const track = { stop: vi.fn() }
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn(() => new Promise((resolve) => { resolveCamera = resolve })) } })
  render(<MemoryRouter><Scanner /></MemoryRouter>)

  fireEvent.click(screen.getByRole('button', { name: 'Open camera' }))
  fireEvent.click(screen.getByRole('button', { name: 'Close camera' }))
  await act(async () => { resolveCamera({ getTracks: () => [track] }) })
  expect(track.stop).toHaveBeenCalledOnce()
  expect(screen.queryByLabelText('Medicine label camera preview')).not.toBeInTheDocument()
})

it('shows camera permission errors while preserving image upload', async () => {
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn().mockRejectedValue(new Error('Permission denied')) } })
  render(<MemoryRouter><Scanner /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Open camera' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Permission denied')
  expect(screen.getByLabelText('Upload medicine image')).toBeEnabled()
})
