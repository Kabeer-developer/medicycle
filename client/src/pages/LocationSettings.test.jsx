import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { LocationSettings } from './LocationSettings'
import { authenticatedRequest } from '../api'

vi.mock('../components/Sidebar', () => ({ Sidebar: () => null }))
vi.mock('../api', () => ({ authenticatedRequest: vi.fn() }))

it('does not present a failed load as an empty saved area and can retry', async () => {
  authenticatedRequest.mockReset()
    .mockRejectedValueOnce(new Error('Connection failed'))
    .mockResolvedValueOnce({ location: null })
  render(<MemoryRouter><LocationSettings /></MemoryRouter>)

  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load current location settings')
  expect(screen.queryByRole('heading', { name: 'No area saved' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Refresh saved area' }))
  expect(await screen.findByRole('heading', { name: 'No area saved' })).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('hides previously loaded sharing settings when a refresh fails', async () => {
  authenticatedRequest.mockReset()
    .mockResolvedValueOnce({ location: {
      latitude: 12.34, longitude: 56.78, sharingEnabled: true, version: 1, updatedAt: '2026-01-01',
    } })
    .mockRejectedValueOnce(new Error('Connection failed'))
  render(<MemoryRouter><LocationSettings /></MemoryRouter>)

  await screen.findByText('Enabled')
  fireEvent.click(screen.getByRole('button', { name: 'Refresh saved area' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Connection failed')
  expect(screen.queryByText('Enabled')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Stop sharing now' })).not.toBeInTheDocument()
})
