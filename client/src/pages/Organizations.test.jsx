import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { OrganizationDashboard } from './OrganizationDashboard'
import { OrganizationsAdmin } from './OrganizationsAdmin'
import { authenticatedRequest } from '../api'

vi.mock('../components/Sidebar', () => ({ Sidebar: () => null }))
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { role: 'ADMIN', email: 'preview@example.test' } }) }))
vi.mock('../api', () => ({ authenticatedRequest: vi.fn() }))

beforeEach(() => { authenticatedRequest.mockReset() })

it('does not show incomplete organization settings after the dashboard load fails and allows retry', async () => {
  const organization = {
    _id: 'org', name: 'Example organization', type: 'NGO', registrationNumber: '123',
    contactEmail: 'preview@example.test', address: { city: 'Example', country: 'Example' },
    verificationStatus: 'Pending', status: 'Active', inventoryMedicineIds: [], verificationDocuments: [],
  }
  let shouldFail = true
  authenticatedRequest.mockImplementation((path) => {
    if (path === '/organizations/me') return Promise.resolve({ organization })
    if (path === '/medicines') return Promise.resolve([])
    if (shouldFail) return Promise.reject(new Error('Connection failed'))
    return Promise.resolve({ organization, inventory: [], donations: [], requests: [] })
  })
  render(<MemoryRouter><OrganizationDashboard /></MemoryRouter>)

  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load organization settings')
  expect(screen.queryByRole('heading', { name: 'Organization profile' })).not.toBeInTheDocument()
  shouldFail = false
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByRole('heading', { name: 'Organization profile' })).toBeInTheDocument()
  expect(screen.getByLabelText('Organization name')).toHaveValue('Example organization')
})

it('loads later review pages and resets to page one when filters change', async () => {
  authenticatedRequest.mockImplementation((path) => {
    const params = new URLSearchParams(path.split('?')[1])
    return Promise.resolve({ organizations: [], total: params.get('verificationStatus') === 'Verified' ? 0 : 21, pageSize: 20 })
  })
  render(<MemoryRouter><OrganizationsAdmin /></MemoryRouter>)

  fireEvent.click(await screen.findByRole('button', { name: 'Next' }))
  expect(await screen.findByText('Page 2')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Verification'), { target: { value: 'Verified' } })
  await waitFor(() => expect(authenticatedRequest).toHaveBeenLastCalledWith(
    '/organizations/admin?page=1&verificationStatus=Verified', expect.anything()
  ))
  expect(await screen.findByText('Page 1')).toBeInTheDocument()
})

it('does not present a failed review queue as an empty result', async () => {
  authenticatedRequest.mockRejectedValue(new Error('Connection failed'))
  render(<MemoryRouter><OrganizationsAdmin /></MemoryRouter>)
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load the review queue')
  expect(screen.queryByRole('heading', { name: 'No organizations match' })).not.toBeInTheDocument()
})
