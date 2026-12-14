import { useEffect, useState } from 'react'
import { Sidebar } from '../components/Sidebar'
import { Button } from '../components/Button'
import { authenticatedRequest } from '../api'
import '../styles/MedicinesList.css'
import '../styles/Impact.css'

const scopes = [
  { key: 'personal', label: 'My impact', endpoint: '/impact/me' },
  { key: 'organization', label: 'Organization', endpoint: '/impact/organization' },
  { key: 'platform', label: 'Platform', endpoint: '/impact/platform' },
]

const numberFormat = new Intl.NumberFormat('en-IN')

function Metric({ label, value, note }) {
  return (
    <article className="mc-card impact-metric">
      <h3>{label}</h3>
      <strong>{numberFormat.format(value)}</strong>
      {note && <p>{note}</p>}
    </article>
  )
}

function TrendChart({ title, data }) {
  const maximum = Math.max(1, ...data.map((period) => period.medicineUnits))
  return (
    <section className="mc-card impact-panel">
      <h2>{title}</h2>
      {data.every((period) => period.medicineUnits === 0)
        ? <p>No completed donations in this period yet.</p>
        : <ol className="impact-chart" aria-label={`${title}, medicine units donated`} tabIndex={0}>
          {data.map((period) => {
            const label = period.label || period.year
            const height = period.medicineUnits ? `${Math.max(3, (period.medicineUnits / maximum) * 100)}%` : '0%'
            return (
              <li key={period.key || period.year} title={`${period.completedDonations} completed donations`}>
                <span className="impact-chart-label">{label}</span>
                <span className="impact-bar"><span style={{ height }} /></span>
                <span className="impact-chart-value">{numberFormat.format(period.medicineUnits)}</span>
                <span className="impact-sr-only">{numberFormat.format(period.completedDonations)} completed donations</span>
              </li>
            )
          })}
        </ol>}
    </section>
  )
}

export function ImpactDashboard() {
  const [scope, setScope] = useState('personal')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const selectedScope = scopes.find((item) => item.key === scope)

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    async function load() {
      setLoading(true)
      setError('')
      try {
        const result = await authenticatedRequest(selectedScope.endpoint, { signal: controller.signal })
        if (active) setData(result)
      } catch (requestError) {
        if (active && requestError.name !== 'AbortError') setError(requestError.message)
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => { active = false; controller.abort() }
  }, [selectedScope.endpoint, refresh])

  return (
    <div className="dashboard-layout">
      <Sidebar />
      <main className="medicines-main impact-page">
        <header className="medicines-header">
          <div>
            <p className="impact-eyebrow">YOUR CONTRIBUTION</p>
            <h1>Impact &amp; analytics</h1>
            <p>Completed handovers are the source of donated and received impact totals.</p>
          </div>
          <Button disabled={loading} onClick={() => setRefresh((value) => value + 1)}>Refresh</Button>
        </header>
        <div className="impact-tabs" role="group" aria-label="Impact scope">
          {scopes.map((item) => (
            <Button key={item.key} aria-pressed={scope === item.key}
              onClick={() => setScope(item.key)}>{item.label}</Button>
          ))}
        </div>
        {error && <p className="mc-alert mc-alert--error" role="alert">Unable to load impact analytics: {error} Refresh to try again.</p>}
        {loading ? <p className="mc-loading" role="status">Loading impact analytics...</p> : !error && data?.scope === scope && <>
          {data.organization && <h2 className="impact-organization-name">{data.organization.name}</h2>}
          <section className="impact-section" aria-label="Factual impact">
            <h2>Factual impact</h2>
            <div className="impact-grid">
              <Metric label="Completed donations" value={data.factual.completedDonations} note="Verified completed handovers" />
              <Metric label="Medicine units donated" value={data.factual.medicineUnits} note="Quantity recorded at handover" />
              {data.received && <>
                <Metric label="Donations received" value={data.received.completedDonations} note="Completed handovers received" />
                <Metric label="Medicine units received" value={data.received.medicineUnits} note="Quantity recorded at receipt" />
              </>}
            </div>
          </section>
          <section className="impact-section" aria-label="Estimated impact">
            <h2>Estimated impact</h2>
            <div className="impact-grid">
              <Metric label="Estimated waste diverted" value={data.estimates.estimatedWasteDivertedKg}
                note="kg · illustrative estimate" />
              <Metric label="Estimated economic value" value={data.estimates.estimatedEconomicValueInr}
                note="INR · illustrative estimate" />
            </div>
          </section>
          <section className="impact-section" aria-label="Supply and demand">
            <h2>Current supply &amp; demand</h2>
            <div className="impact-grid">
              <Metric label="Available listed units" value={data.supplyDemand.availableListedUnits}
                note="Eligible unreserved units" />
              <Metric label="Active listings" value={data.supplyDemand.activeListings} />
              <Metric label="Pending requests" value={data.supplyDemand.pendingRequests} />
              <Metric label="Units requested" value={data.supplyDemand.requestedUnits}
                note="Quantities on pending requests" />
            </div>
          </section>
          <div className="impact-trends">
            <TrendChart title="Monthly donation trend · last 12 months" data={data.monthlyTrends} />
            <TrendChart title="Yearly donation trend · last 5 years" data={data.yearlyTrends} />
          </div>
          <details className="mc-card impact-methodology">
            <summary>Impact methodology and estimate factors</summary>
            <p><strong>Factual metrics:</strong> count only handovers with status Completed and a recorded completion time.
              Medicine units are summed from the quantity confirmed in each completed handover. Pending, expired,
              cancelled, and otherwise incomplete transfers are excluded.</p>
            <p><strong>Waste estimate:</strong> completed units × {data.estimates.methodology.environmentalFactorKgPerUnit} kg.
              {` ${data.estimates.methodology.environmentalDescription}`}</p>
            <p><strong>Economic estimate:</strong> completed units × ₹{data.estimates.methodology.economicFactorInrPerUnit}.
              {` ${data.estimates.methodology.economicDescription}`}</p>
            <p>Monthly and yearly trends use the recorded UTC completion date. Supply counts only currently eligible,
              unreserved published units; demand counts pending requests. Platform totals are aggregated and do not
              expose user or organization identities.</p>
          </details>
        </>}
      </main>
    </div>
  )
}
