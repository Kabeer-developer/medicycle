function normalizeRecallValue(value) {
  return typeof value === 'string' ? value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase() : ''
}

function isUnknown(value) {
  const text = normalizeRecallValue(value)
  return !text || !/[\p{L}\p{N}]/u.test(text) ||
    /^(?:unknown|n\/?a|none|not (?:known|provided)|tbd)$/.test(text)
}

function matchRecall(medicine, recall) {
  let uncertain = false
  for (const [field, expected] of [
    [recall.matchBy === 'Generic' ? 'genericName' : 'name', recall.medicineName],
    ['manufacturer', recall.manufacturer], ['strength', recall.strength], ['form', recall.form],
  ]) {
    if (!expected) continue
    if (isUnknown(medicine[field])) uncertain = true
    else if (normalizeRecallValue(medicine[field]) !== normalizeRecallValue(expected)) return null
  }
  if (!recall.allBatches) {
    if (isUnknown(medicine.batchNumber)) uncertain = true
    else if (!recall.batchNumbers.some((batch) =>
      normalizeRecallValue(batch) === normalizeRecallValue(medicine.batchNumber))) return null
  }
  return uncertain ? 'Potential' : 'Affected'
}

function publicRecall(recall) {
  return {
    _id: String(recall._id), reference: recall.reference, matchBy: recall.matchBy,
    medicineName: recall.medicineName, manufacturer: recall.manufacturer,
    strength: recall.strength, form: recall.form, allBatches: recall.allBatches,
    batchNumbers: recall.batchNumbers, severity: recall.severity, reason: recall.reason,
    sourceName: recall.sourceName, sourceUrl: recall.sourceUrl, noticeDate: recall.noticeDate,
    status: recall.status, createdAt: recall.createdAt, updatedAt: recall.updatedAt,
    version: recall.__v, notificationsPending: recall.notificationsPending,
  }
}

function recallMatches(medicine, recalls) {
  return recalls.filter((recall) => recall.status === 'Active').flatMap((recall) => {
    const match = matchRecall(medicine, recall)
    return match ? [{ ...publicRecall(recall), match }] : []
  })
}

module.exports = { normalizeRecallValue, isUnknown, matchRecall, publicRecall, recallMatches }
