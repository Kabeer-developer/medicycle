import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { TrustProfile } from './TrustProfile'
import { TrustReviewAdmin } from './TrustReviewAdmin'
import { authenticatedRequest } from '../api'

vi.mock('../components/Sidebar', () => ({ Sidebar: () => null }))
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me', role: 'ADMIN' } }) }))
vi.mock('../api', () => ({ authenticatedRequest: vi.fn() }))

beforeEach(() => { authenticatedRequest.mockReset() })

it('pages the moderation queue and resets the page when the status changes', async () => {
  authenticatedRequest.mockImplementation((path) => {
    const params = new URLSearchParams(path.split('?')[1])
    return Promise.resolve({ reviews: [], total: params.get('status') === 'Pending' ? 21 : 0, pageSize: 20 })
  })
  render(<MemoryRouter><TrustReviewAdmin /></MemoryRouter>)

  fireEvent.click(await screen.findByRole('button', { name: 'Next' }))
  expect(await screen.findByText('Page 2')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'Published' } })
  await waitFor(() => expect(authenticatedRequest).toHaveBeenLastCalledWith(
    '/trust/admin/reviews?status=Published&page=1', expect.anything()
  ))
  expect(await screen.findByText('Page 1')).toBeInTheDocument()
})

it('hides stale reviews when loading a different status fails and retries the queue', async () => {
  const review = { _id: 'review', rating: 5, reviewerRole: 'Donor', revieweeType: 'User', createdAt: '2026-01-01', status: 'Pending', tags: [], history: [], version: 1 }
  let fail = false
  authenticatedRequest.mockImplementation(() => fail
    ? Promise.reject(new Error('Connection failed'))
    : Promise.resolve({ reviews: [review], total: 1, pageSize: 20 }))
  render(<MemoryRouter><TrustReviewAdmin /></MemoryRouter>)

  expect(await screen.findByRole('heading', { name: /Donor review/ })).toBeInTheDocument()
  fail = true
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'Published' } })
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load reviews')
  expect(screen.queryByRole('heading', { name: /Donor review/ })).not.toBeInTheDocument()
  fail = false
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
  expect(await screen.findByRole('heading', { name: /Donor review/ })).toBeInTheDocument()
})

it('requires a reason and submits the review version when moderating', async () => {
  const review = { _id: 'review', rating: 5, reviewerRole: 'Donor', revieweeType: 'User', createdAt: '2026-01-01', status: 'Pending', tags: [], history: [], version: 3 }
  authenticatedRequest.mockImplementation((path, options) => options?.method === 'PATCH'
    ? Promise.resolve({})
    : Promise.resolve({ reviews: [review], total: 1, pageSize: 20 }))
  render(<MemoryRouter><TrustReviewAdmin /></MemoryRouter>)

  fireEvent.click(await screen.findByRole('button', { name: 'Publish' }))
  expect(screen.getByRole('alert')).toHaveTextContent('at least 10 characters')
  fireEvent.change(screen.getByLabelText('Moderation reason (10-1000 characters)'), { target: { value: 'Reviewed against policy' } })
  fireEvent.click(screen.getByRole('button', { name: 'Publish' }))
  await waitFor(() => expect(authenticatedRequest).toHaveBeenCalledWith(
    '/trust/admin/reviews/review', expect.objectContaining({
      method: 'PATCH', body: JSON.stringify({ action: 'Publish', reason: 'Reviewed against policy', version: 3 }),
    })
  ))
})

it('retries a failed trust profile without losing its privacy notice', async () => {
  authenticatedRequest.mockRejectedValueOnce(new Error('Connection failed')).mockResolvedValueOnce({
    profile: {
      displayName: 'Example member', notice: 'Reviewer identities are not public.',
      completedTransactions: 0, completedAsDonor: 0, completedAsRecipient: 0,
      reviewCount: 0, averageRating: null, responsesWithin24Hours: 0, responseCount: 0,
      badges: [], ratingDistribution: {}, reviews: [], ownReviews: { reviews: [], total: 0, page: 1, pageSize: 20 },
    },
  })
  render(<MemoryRouter initialEntries={['/trust/users/me']}><Routes>
    <Route path="/trust/users/:id" element={<TrustProfile />} />
  </Routes></MemoryRouter>)

  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load trust profile')
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByText('Reviewer identities are not public.')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Your review history' })).toBeInTheDocument()
})

it('loads organization profiles through the configured route without showing personal history', async () => {
  authenticatedRequest.mockResolvedValue({
    profile: {
      displayName: 'Example organization', organizationType: 'NGO', verificationStatus: 'Verified', status: 'Active',
      notice: 'Reviewer identities are not public.', completedTransactions: 1, reviewCount: 0, averageRating: null,
      badges: [], ratingDistribution: {}, reviews: [],
    },
  })
  render(<MemoryRouter initialEntries={['/trust/organizations/org']}><Routes>
    <Route path="/trust/organizations/:id" element={<TrustProfile />} />
  </Routes></MemoryRouter>)

  expect(await screen.findByRole('heading', { name: 'Example organization' })).toBeInTheDocument()
  expect(authenticatedRequest).toHaveBeenCalledWith('/trust/organizations/org?page=1', expect.anything())
  expect(screen.queryByRole('heading', { name: 'Your review history' })).not.toBeInTheDocument()
})
