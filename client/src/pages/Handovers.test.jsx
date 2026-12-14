import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { Handovers } from './Handovers'
import { authenticatedRequest } from '../api'
import { BrowserQRCodeReader } from '@zxing/browser'

vi.mock('../components/Sidebar', () => ({ Sidebar: () => null }))
vi.mock('../api', () => ({ authenticatedRequest: vi.fn() }))
vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,cHJldmlldw==') } }))
vi.mock('@zxing/browser', () => ({ BrowserQRCodeReader: vi.fn() }))

it('allows the donor to generate another QR code after the displayed code expires', async () => {
  const handover = {
    _id: 'handover-1', requestId: 'request-1', status: 'Initiated',
    medicine: { name: 'Example medicine' }, quantity: 1,
    donor: { _id: 'donor', displayName: 'Donor' }, recipient: { _id: 'recipient', displayName: 'Recipient' },
    initiatedAt: '2026-01-01', expiresAt: '2030-01-01',
    qrExpiresAt: new Date(Date.now() + 300000).toISOString(),
    canRefreshQr: true, history: [],
  }
  authenticatedRequest.mockImplementation((path) => path === '/handovers/handover-1/qr'
    ? Promise.resolve({ qrPayload: 'preview-qr' })
    : Promise.resolve({ handovers: [handover], total: 1, pageSize: 10 }))
  render(<MemoryRouter><Handovers /></MemoryRouter>)

  const generate = await screen.findByRole('button', { name: 'Generate handover QR code' })
  await import('qrcode')
  vi.useFakeTimers()
  try {
    await act(async () => { fireEvent.click(generate) })
    expect(screen.getByRole('img', { name: 'Single-use QR code for Example medicine handover' })).toBeInTheDocument()
    await act(async () => { await vi.advanceTimersByTimeAsync(300000) })
    expect(screen.queryByRole('img', { name: 'Single-use QR code for Example medicine handover' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Generate handover QR code' })).toBeEnabled()
  } finally {
    vi.useRealTimers()
  }
})

it.each(['stop', 'unmount'])('stops a camera that finishes starting after %s', async (action) => {
  let resolveCamera
  let onDecoded
  const controls = { stop: vi.fn() }
  const decodeFromVideoDevice = vi.fn((device, video, callback) => {
    onDecoded = callback
    return new Promise((resolve) => { resolveCamera = resolve })
  })
  BrowserQRCodeReader.mockImplementation(function () { return { decodeFromVideoDevice } })
  authenticatedRequest.mockReset().mockResolvedValue({
    handovers: [{
      _id: 'handover-1', requestId: 'request-1', status: 'Initiated',
      medicine: { name: 'Example medicine' }, quantity: 1,
      donor: { _id: 'donor', displayName: 'Donor' }, recipient: { _id: 'recipient', displayName: 'Recipient' },
      initiatedAt: '2026-01-01', expiresAt: '2030-01-01', canScan: true, history: [],
    }],
    total: 1, pageSize: 10,
  })
  const { unmount } = render(<MemoryRouter><Handovers /></MemoryRouter>)
  fireEvent.click(await screen.findByRole('button', { name: 'Scan donor QR code' }))
  await waitFor(() => expect(decodeFromVideoDevice).toHaveBeenCalled())

  if (action === 'stop') fireEvent.click(screen.getByRole('button', { name: 'Stop camera' }))
  else unmount()
  await act(async () => {
    onDecoded({ getText: () => '{"handoverId":"handover-1","token":"synthetic"}' })
    resolveCamera(controls)
  })

  expect(controls.stop).toHaveBeenCalledOnce()
  expect(authenticatedRequest).not.toHaveBeenCalledWith(
    '/handovers/handover-1/scan', expect.anything()
  )
})
