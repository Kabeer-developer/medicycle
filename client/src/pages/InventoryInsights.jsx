import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Sidebar } from '../components/Sidebar'
import { authenticatedRequest } from '../api'
import '../styles/MedicinesList.css'
import '../styles/ExpiryDashboard.css'
import '../styles/InventoryInsights.css'

export function InventoryInsights() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [request, setRequest] = useState({ useAI: false })
  const [filters, setFilters] = useState({ search: '', priority: '' })

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    async function load() {
      setLoading(true)
      setError('')
      try {
        const result = await authenticatedRequest(
          request.useAI ? '/insights/generate' : '/insights',
          { method: request.useAI ? 'POST' : 'GET', signal: controller.signal }
        )
        if (active) setData(result)
      } catch (err) {
        if (active && err.name !== 'AbortError') setError(err.message)
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => {
      active = false
      controller.abort()
    }
  }, [request])

  const recommendations = useMemo(() => (data?.recommendations || []).filter((item) =>
    (!filters.priority || item.priority === filters.priority) &&
    item.name.toLowerCase().includes(filters.search.trim().toLowerCase())
  ), [data, filters])

  const summary = data?.summary
  return (
    <div className="dashboard-layout">
      <Sidebar />
      <main className="medicines-main insights-page">
        <header className="medicines-header">
          <div>
            <p className="insights-eyebrow">YOUR INVENTORY</p>
            <h1>AI Inventory Insights</h1>
            <p>Understand expiry risks and prioritize inventory reviews.</p>
          </div>
          <div className="insights-actions">
            <button type="button" className="btn-small edit" disabled={loading}
              onClick={() => setRequest({ useAI: false })}>Refresh inventory</button>
            <button type="button" className="btn-add-medicine" disabled={loading || !summary?.totalMedicines}
              onClick={() => setRequest({ useAI: true })}>
              {loading && request.useAI ? 'Generating...' : 'Generate AI insights'}
            </button>
          </div>
        </header>

        <p className="insights-privacy">
          AI generation sends anonymous quantities, expiry-day counts, packaging facts, and recall-risk codes to Gemini.
          Medicine names, images, notes, account details, and database IDs are not sent.
          All suggestions are read-only. You must review and save any inventory changes yourself.
        </p>
        {loading && <p role="status">{request.useAI ? 'Generating and validating AI insights...' : 'Analyzing inventory...'}</p>}
        {error && <div className="error" role="alert">
          {error}{data && ' The previous analysis is still displayed below; refresh to try again.'}
        </div>}
        {data && (
          <>
            <section className={`insights-source ${data.fallbackReason ? 'insights-fallback' : ''}`} aria-label="Analysis source">
              <strong>{data.source === 'gemini' ? 'Gemini-assisted analysis' : 'Rule-based analysis'}</strong>
              <p>{data.notice}</p>
              <small>Generated {new Date(data.generatedAt).toLocaleString()}. Regenerate after inventory changes.</small>
            </section>
            <section aria-labelledby="insights-summary">
              <h2 id="insights-summary">Inventory summary</h2>
              <p className="insights-overview">{data.overview}</p>
              <div className="expiry-summary">
                {[
                  ['Medicines', summary.totalMedicines, `${summary.stockedMedicines} with remaining stock`],
                  ['Recorded units', summary.totalUnits, 'Across all inventory entries'],
                  ['Expired stock', summary.expiredMedicines, `${summary.expiredUnits} expired unit(s)`],
                  ['Recall matches / possible matches', `${summary.recalledMedicines} / ${summary.possibleRecallMedicines}`, 'Donation blocked / held for label verification'],
                  ['Expiring within 30 days', summary.expiringMedicines, `${summary.expiringUnits} unit(s) approaching expiry`],
                  ['Expiring within 7 days', summary.urgentMedicines, 'Including the printed expiry day'],
                  ['Damaged / out of stock', `${summary.damagedMedicines} / ${summary.outOfStock}`, 'Damaged packs / empty entries'],
                ].map(([label, count, detail]) => (
                  <div className="expiry-summary-card" key={label}>
                    <span>{label}</span><strong>{count}</strong><small>{detail}</small>
                  </div>
                ))}
              </div>
              <p className="insights-note">
                Expiry and packaging risk counts include only entries with remaining stock; categories can overlap.
                Units are recorded quantities, not doses. These insights do not assess treatment suitability,
                recommend dosing, or establish that a medicine is safe to use.
              </p>
            </section>

            {summary.totalMedicines === 0 ? (
              <div className="empty-state">
                <h2>Your inventory is empty</h2>
                <p>Add a medicine or scan a pack to get started.</p>
                <Link to="/medicines/add" className="btn-add-medicine">Add medicine</Link>
              </div>
            ) : (
              <section aria-labelledby="insights-priorities">
                <h2 id="insights-priorities">Priority medicines &amp; review actions</h2>
                <p>Critical risks appear first, followed by high, medium, and low-priority reviews.
                  AI can select only actions and explanations supported by the inventory facts.</p>
                <div className="medicines-filters">
                  <input className="filter-input" aria-label="Search insight medicines" placeholder="Search medicines..."
                    value={filters.search} onChange={(event) => setFilters({ ...filters, search: event.target.value })} />
                  <select className="filter-select" aria-label="Filter by priority" value={filters.priority}
                    onChange={(event) => setFilters({ ...filters, priority: event.target.value })}>
                    <option value="">All priorities</option>
                    <option value="critical">Critical</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
                {recommendations.length === 0 ? (
                  <div className="insights-empty">
                    <p>{filters.search || filters.priority ? 'No medicines match these filters.' : 'No priority reviews right now.'}</p>
                    {(filters.search || filters.priority) && <button type="button" className="btn-small edit"
                      onClick={() => setFilters({ search: '', priority: '' })}>Clear filters</button>}
                  </div>
                ) : (
                  <div className="insights-list">
                    {recommendations.map((item) => (
                      <article key={item.medicineId} className={`insight-card priority-${item.priority}`}>
                        <div className="insight-card-heading">
                          <h3><Link to={`/medicines/${item.medicineId}`}>{item.name}</Link></h3>
                          <span className="insight-priority">{item.priority} priority</span>
                        </div>
                        <p>{item.quantity} unit(s) | Expiry: {item.expiryDate} | {item.status}
                          {' '}| Packaging: {item.packagingCondition || 'Not recorded'}</p>
                        <h4>{item.action.label}</h4>
                        <p>{item.action.description}</p>
                        <strong>Why this recommendation?</strong>
                        <ul>{item.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
                        <Link className="btn-small edit" to={`/medicines/${item.medicineId}`}>Review medicine</Link>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  )
}
