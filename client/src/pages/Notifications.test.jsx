import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { Notifications } from './Notifications'
import { authenticatedRequest } from '../api'

vi.mock('../components/Sidebar', () => ({ Sidebar: () => null }))
vi.mock('../api', () => ({ authenticatedRequest: vi.fn() }))

it('shows a preferences error without an indefinite loading message', async () => {
  authenticatedRequest.mockImplementation((path) => path === '/notifications/preferences'
    ? Promise.reject(new Error('Preferences unavailable'))
    : Promise.resolve({ notifications: [], unread: 0, total: 0, pageSize: 10 }))
  render(<MemoryRouter><Notifications /></MemoryRouter>)

  expect(await screen.findByRole('alert')).toHaveTextContent('Preferences unavailable')
  expect(screen.queryByText('Loading notification preferences...')).not.toBeInTheDocument()
  expect(await screen.findByRole('heading', { name: 'No notifications' })).toBeInTheDocument()
})

it('clears notification filters after an empty result', async () => {
  authenticatedRequest.mockImplementation((path) => Promise.resolve(path === '/notifications/preferences'
    ? { preferences: {} }
    : { notifications: [], unread: 0, total: 0, pageSize: 10 }))
  render(<MemoryRouter><Notifications /></MemoryRouter>)

  await screen.findByRole('heading', { name: 'No notifications' })
  fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'expiry' } })
  await screen.findByRole('heading', { name: 'No matching notifications' })
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
  await waitFor(() => expect(screen.getByLabelText('Category')).toHaveValue(''))
  expect(await screen.findByRole('heading', { name: 'No notifications' })).toBeInTheDocument()
})

it('hides outdated notifications after a failed filter change and allows refresh', async () => {
  let fail = false
  authenticatedRequest.mockImplementation((path) => {
    if (path === '/notifications/preferences') return Promise.resolve({ preferences: {} })
    if (fail) return Promise.reject(new Error('Connection failed'))
    return Promise.resolve({
      notifications: [{ _id: 'one', title: 'Earlier update', category: 'donation',
        message: 'Example', targetPath: '/donations', createdAt: '2026-01-01' }],
      unread: 1, total: 1, pageSize: 10,
    })
  })
  render(<MemoryRouter><Notifications /></MemoryRouter>)

  await screen.findByRole('heading', { name: 'Earlier update' })
  fail = true
  fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'expiry' } })
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load notifications')
  expect(screen.queryByRole('heading', { name: 'Earlier update' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Mark all read' })).toBeDisabled()
  fail = false
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
  expect(await screen.findByRole('heading', { name: 'Earlier update' })).toBeInTheDocument()
})

it('prevents editing stale preferences while refresh fails', async () => {
  let preferenceCalls = 0
  authenticatedRequest.mockImplementation((path) => {
    if (path !== '/notifications/preferences') return Promise.resolve({ notifications: [], unread: 0, total: 0, pageSize: 10 })
    preferenceCalls += 1
    if (preferenceCalls === 2) return Promise.reject(new Error('Preferences unavailable'))
    return Promise.resolve({ preferences: { expiry: preferenceCalls === 1 } })
  })
  render(<MemoryRouter><Notifications /></MemoryRouter>)
  const expiry = await screen.findByRole('checkbox', { name: 'Expiry' })
  await waitFor(() => expect(expiry).toBeEnabled())

  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Preferences unavailable')
  expect(expiry).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
  await waitFor(() => expect(expiry).toBeEnabled())
  expect(expiry).not.toBeChecked()
})
