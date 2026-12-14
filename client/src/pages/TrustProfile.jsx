import { useEffect, useState } from 'react'
import { Link, useMatch } from 'react-router-dom'
import { Sidebar } from '../components/Sidebar'
import { authenticatedRequest } from '../api'
import { useAuth } from '../contexts/AuthContext'
import '../styles/MedicinesList.css'
import '../styles/Trust.css'

function ReviewCard({ review }) {
  return (
    <article className="trust-review">
      <header><strong>{review.rating}/5</strong><span>{review.reviewer}</span>
        <time>{new Date(review.createdAt).toLocaleDateString()}</time></header>
      {review.tags.length > 0 && <p>{review.tags.join(' · ')}</p>}
      {review.comment && <p className="trust-review-comment">{review.comment}</p>}
      <Link to={`/reports/new?type=Review&id=${review._id}`}>Report review</Link>
    </article>
  )
}

export function TrustProfile() {
  const { type, id } = useMatch('/trust/:type/:id')?.params || {}
  const { user } = useAuth()
  const [ownPage, setOwnPage] = useState(1)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const isOrganization = type === 'organizations'
  const ownProfile = !isOrganization && user?.id === id

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    async function load() {
      setLoading(true)
      setError('')
      setProfile(null)
      try {
        if (!['users', 'organizations'].includes(type)) throw new Error('Invalid trust profile type.')
        const result = await authenticatedRequest(`/trust/${type}/${id}?page=${ownPage}`, { signal: controller.signal })
        if (active) setProfile(result.profile)
      } catch (err) {
        if (active && err.name !== 'AbortError') setError(err.message)
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => { active = false; controller.abort() }
  }, [type, id, ownPage, refresh])

  return (
    <div className="dashboard-layout">
      <Sidebar />
      <main className="medicines-main trust-page">
        <header className="medicines-header">
          <div><p className="trust-eyebrow">COMMUNITY</p><h1>Trust profile</h1><p>Recorded activity and moderated transaction reviews.</p></div>
          <Link className="trust-header-link" to="/profile">Account settings</Link>
        </header>
        {error && <div className="trust-load-error"><p className="error" role="alert">Unable to load trust profile: {error}</p>
          <button type="button" onClick={() => setRefresh((value) => value + 1)}>Retry</button></div>}
        {loading ? <p role="status">Loading trust profile...</p> : profile && <>
          <section className="trust-panel">
            <header className="trust-admin-review-heading">
              <h2>{profile.displayName}</h2>
              {!isOrganization && !ownProfile && <Link to={`/reports/new?type=User&id=${id}`}>Report user</Link>}
            </header>
            <p>{isOrganization
              ? `${profile.organizationType} · ${profile.verificationStatus} · ${profile.status}`
              : 'MediCycle member'}</p>
            <p className="trust-notice">{profile.notice}</p>
            <div className="trust-metrics">
              <div><strong>{profile.completedTransactions}</strong><span>Completed handovers</span></div>
              <div><strong>{profile.reviewCount}</strong><span>Published reviews</span></div>
              <div><strong>{profile.averageRating ?? '—'}</strong><span>Average rating</span></div>
              {!isOrganization && <>
                <div><strong>{profile.completedAsDonor}</strong><span>As donor</span></div>
                <div><strong>{profile.completedAsRecipient}</strong><span>As recipient</span></div>
                <div><strong>{profile.responsesWithin24Hours}/{profile.responseCount}</strong><span>Donor responses within 24 hours</span></div>
              </>}
            </div>
            <h3>Trust badges</h3>
            <ul className="trust-badges">
              {profile.badges.map((badge) => (
                <li key={badge.id} className={badge.earned ? 'earned' : ''}>
                  <strong>{badge.label}</strong><span>{badge.earned ? 'Earned' : 'Not yet earned'}</span>
                  <p>{badge.description}</p>
                </li>
              ))}
            </ul>
            <h3>Published review ratings</h3>
            <ul className="trust-rating-distribution">
              {Object.entries(profile.ratingDistribution).reverse().map(([rating, count]) => (
                <li key={rating}>{rating} star{rating === '1' ? '' : 's'}: {count}</li>
              ))}
            </ul>
          </section>

          <section className="trust-panel">
            <h2>Recent reviews</h2>
            {profile.reviews.length ? profile.reviews.map((review) => (
              <ReviewCard key={review._id} review={review} />
            )) : <p>No moderated reviews have been published.</p>}
          </section>

          {ownProfile && <section className="trust-panel">
            <h2>Your review history</h2>
            {profile.ownReviews.reviews.length ? profile.ownReviews.reviews.map((review) => (
              <article className="trust-review" key={review._id}>
                <header><strong>{review.rating}/5</strong><span>{review.status}</span>
                  <time>{new Date(review.createdAt).toLocaleDateString()}</time></header>
                {review.tags.length > 0 && <p>{review.tags.join(' · ')}</p>}
                {review.comment && <p className="trust-review-comment">{review.comment}</p>}
                {review.moderationReason && <p>Moderator note: {review.moderationReason}</p>}
              </article>
            )) : <p>You have not submitted any reviews.</p>}
            {profile.ownReviews.total > profile.ownReviews.pageSize && <div className="donation-actions trust-pagination" aria-label="Your review history pages">
              <button type="button" disabled={profile.ownReviews.page === 1}
                onClick={() => setOwnPage((page) => page - 1)}>Previous</button>
              <span>Page {profile.ownReviews.page}</span>
              <button type="button" disabled={profile.ownReviews.page * profile.ownReviews.pageSize >= profile.ownReviews.total}
                onClick={() => setOwnPage((page) => page + 1)}>Next</button>
            </div>}
          </section>}
        </>}
      </main>
    </div>
  )
}
