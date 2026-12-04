import { Link } from 'react-router-dom'

export function SafetyAssessment({ safety }) {
  if (!safety) return <p role="alert">Safety assessment unavailable. Refresh before attempting donation.</p>
  return (
    <section className="donation-notice" aria-label="Donation safety assessment">
      <h3>Donation safety: {safety.outcome === 'ReviewRequired' ? 'Review required' : safety.outcome}</h3>
      {safety.reasons.length > 0 && <ul>{safety.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>}
      {safety.recalls?.map((recall) => <p key={recall._id}>
        {recall.match === 'Potential' ? 'Possible recall match' : 'Recalled'}: {' '}
        <Link to={`/recalls/${recall._id}`}>{recall.reference} | {recall.severity}</Link>
        {' | '}<a href={recall.sourceUrl} target="_blank" rel="noreferrer">Source: {recall.sourceName}</a>
      </p>)}
      {safety.warnings.map((warning) => <p key={warning.code}>{warning.message}</p>)}
      <small>Checked: {new Date(safety.checkedAt).toLocaleString()}
        {safety.reviewValidUntil && ` | Verification expires: ${new Date(safety.reviewValidUntil).toLocaleString()}`}
        {' | '}Safety is checked again on donation actions. Eligibility is not a medical recommendation.</small>
    </section>
  )
}
