const Medicine = require('../models/Medicine')
const gemini = require('../config/gemini')
const { getExpiryInfo } = require('../utils/expiry')
const recallRegistry = require('./recallRegistry')
const { recallMatches } = require('../utils/recalls')

const riskOrder = { critical: 0, high: 1, medium: 2, low: 3 }
const actionLabels = {
  'check-recall': 'Follow recall safety instructions',
  'safe-disposal': 'Ask a pharmacist about safe disposal',
  'check-packaging': 'Have damaged packaging checked',
  'review-expiry': 'Review the approaching expiry date',
  'check-stock': 'Verify the inventory quantity',
  'monitor-storage': 'Continue expiry and storage checks',
  'review-donation': 'Review donation requirements',
}
const focusLabels = {
  recalled: 'Active recall matches exist. Do not donate affected stock; follow the source notice and consult a pharmacist.',
  'recall-review': 'Some records may match recalls because label information is missing. Verify the label before donation.',
  expired: 'Review expired stock first; do not use or donate it.',
  packaging: 'Damaged packs need a pharmacist review, regardless of expiry.',
  urgent: 'Some stocked medicines expire within 7 days, including today.',
  expiring: 'Review stocked medicines approaching expiry within 30 days.',
  stock: 'Some inventory entries have no remaining units.',
  stable: 'No stocked medicine is currently expired, damaged, or within 30 days of expiry.',
  empty: 'Add medicines to your inventory to receive insights.',
}

function analyzeMedicine(medicine, now, recalls) {
  if (!Number.isFinite(medicine.quantity) || medicine.quantity < 0) {
    throw new Error('Inventory contains an invalid quantity. Correct the medicine before generating insights.')
  }
  const expiry = getExpiryInfo(medicine, now)
  const matches = recallMatches(medicine, recalls)
  const recallMatch = matches.some((recall) => recall.match === 'Affected') ? 'Affected' : matches.length ? 'Potential' : null
  let priority, primaryReason, action
  if (medicine.quantity === 0) {
    priority = 'low'; primaryReason = 'OUT_OF_STOCK'; action = 'check-stock'
  } else if (recallMatch === 'Affected') {
    priority = 'critical'; primaryReason = 'ACTIVE_RECALL'; action = 'check-recall'
  } else if (expiry.status === 'Expired') {
    priority = 'critical'; primaryReason = 'EXPIRED'; action = 'safe-disposal'
  } else if (recallMatch === 'Potential') {
    priority = 'high'; primaryReason = 'POTENTIAL_RECALL'; action = 'check-recall'
  } else if (medicine.packagingCondition === 'Damaged') {
    priority = 'high'; primaryReason = 'DAMAGED_PACKAGING'; action = 'check-packaging'
  } else if (expiry.daysUntilExpiry <= 7) {
    priority = 'high'; primaryReason = 'EXPIRING_7_DAYS'; action = 'review-expiry'
  } else if (expiry.daysUntilExpiry <= 30) {
    priority = 'medium'; primaryReason = 'EXPIRING_30_DAYS'; action = 'review-expiry'
  } else {
    priority = 'low'; primaryReason = 'STABLE_EXPIRY'; action = 'monitor-storage'
  }
  const evidence = {
    [primaryReason]: primaryReason === 'ACTIVE_RECALL' ? 'The recorded medicine and batch match an active local recall.'
      : primaryReason === 'POTENTIAL_RECALL' ? 'Missing label details could match an active local recall.'
      : primaryReason === 'OUT_OF_STOCK' ? 'The recorded quantity is zero.'
      : primaryReason === 'EXPIRED' ? `The expiry date passed ${Math.abs(expiry.daysUntilExpiry)} day(s) ago.`
        : primaryReason === 'DAMAGED_PACKAGING' ? 'Packaging is recorded as damaged.'
          : `The expiry date is ${expiry.daysUntilExpiry === 0 ? 'today' : `in ${expiry.daysUntilExpiry} day(s)`}.`,
  }
  if (medicine.quantity > 0) {
    evidence.HAS_STOCK = `${medicine.quantity} unit(s) remain in inventory.`
  }
  if (medicine.packagingCondition === 'Open') {
    evidence.OPEN_PACKAGING = 'Packaging is recorded as open; follow the label and ask a pharmacist about storage or in-use limits.'
  }
  const actions = [action]
  if (!recallMatch && medicine.quantity > 0 && medicine.packagingCondition === 'Sealed' &&
      medicine.availableForDonation && expiry.daysUntilExpiry > 0) {
    actions.push('review-donation')
    evidence.SEALED_PACKAGING = 'Packaging is recorded as sealed; donation eligibility still requires separate checks.'
  }
  return {
    medicineId: String(medicine._id),
    name: medicine.name,
    quantity: medicine.quantity,
    expiryDate: new Date(medicine.expiryDate).toISOString().slice(0, 10),
    packagingCondition: medicine.packagingCondition,
    status: expiry.status,
    daysUntilExpiry: expiry.daysUntilExpiry,
    priority, primaryReason, actions, evidence, recallMatch,
    defaultAction: action,
    recommendation: expiry.recommendation,
  }
}

function inventorySummary(items) {
  const stocked = items.filter((item) => item.quantity > 0)
  const expired = stocked.filter((item) => item.status === 'Expired')
  const expiring = stocked.filter((item) => item.status === 'Expiring')
  return {
    totalMedicines: items.length,
    stockedMedicines: stocked.length,
    totalUnits: items.reduce((sum, item) => sum + item.quantity, 0),
    expiredMedicines: expired.length,
    expiredUnits: expired.reduce((sum, item) => sum + item.quantity, 0),
    expiringMedicines: expiring.length,
    expiringUnits: expiring.reduce((sum, item) => sum + item.quantity, 0),
    urgentMedicines: expiring.filter((item) => item.daysUntilExpiry <= 7).length,
    damagedMedicines: stocked.filter((item) => item.packagingCondition === 'Damaged').length,
    outOfStock: items.length - stocked.length,
    recalledMedicines: stocked.filter((item) => item.recallMatch === 'Affected').length,
    possibleRecallMedicines: stocked.filter((item) => item.recallMatch === 'Potential').length,
  }
}

function availableFocus(summary) {
  const focus = []
  if (summary.recalledMedicines) focus.push('recalled')
  if (summary.expiredMedicines) focus.push('expired')
  if (summary.possibleRecallMedicines) focus.push('recall-review')
  if (summary.damagedMedicines) focus.push('packaging')
  if (summary.urgentMedicines) focus.push('urgent')
  if (summary.expiringMedicines) focus.push('expiring')
  if (summary.outOfStock) focus.push('stock')
  if (!focus.length) focus.push(summary.totalMedicines ? 'stable' : 'empty')
  return focus
}

function hasExactKeys(value, keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key))
}

function validateAIResponse(response, items, focusOptions) {
  if (!hasExactKeys(response, ['focus', 'recommendations']) ||
      !focusOptions.includes(response.focus) ||
      !Array.isArray(response.recommendations) ||
      response.recommendations.length !== items.length) {
    throw new Error('Invalid inventory insights response')
  }
  const byRef = new Map(items.map((item) => [item.ref, item]))
  const seen = new Set()
  let previousRisk = -1
  for (const recommendation of response.recommendations) {
    if (!hasExactKeys(recommendation, ['medicineRef', 'action', 'reasonCodes'])) {
      throw new Error('Invalid recommendation fields')
    }
    const item = byRef.get(recommendation.medicineRef)
    if (!item || seen.has(item.ref) || !item.actions.includes(recommendation.action) ||
        !Array.isArray(recommendation.reasonCodes) ||
        !recommendation.reasonCodes.includes(item.primaryReason) ||
        recommendation.reasonCodes.some((code) =>
          typeof code !== 'string' || !Object.hasOwn(item.evidence, code)) ||
        new Set(recommendation.reasonCodes).size !== recommendation.reasonCodes.length ||
        riskOrder[item.priority] < previousRisk) {
      throw new Error('Recommendation is not supported by inventory evidence')
    }
    seen.add(item.ref)
    previousRisk = riskOrder[item.priority]
  }
  // An overview must not downplay a higher-priority safety concern.
  const requiredFocus = focusOptions[0]
  if (requiredFocus === 'packaging'
    ? !['packaging', 'urgent'].includes(response.focus)
    : response.focus !== requiredFocus) {
    throw new Error('Inventory overview omits a critical risk')
  }
  return response
}

function presentRecommendation(item, selection) {
  const description = selection.action === 'check-recall'
    ? 'Donation is blocked or held for recall review. Open the medicine safety assessment and source notice; consult a pharmacist. Do not infer safety from expiry alone.'
    : selection.action === 'review-donation'
    ? 'Review local donation requirements with an approved organization. A sealed pack and future expiry do not guarantee eligibility. Nothing has been listed or donated.'
    : selection.action === 'check-stock'
      ? 'Verify the actual remaining quantity before manually updating this inventory entry.'
      : item.recommendation
  return {
    medicineId: item.medicineId, name: item.name, quantity: item.quantity,
    expiryDate: item.expiryDate, packagingCondition: item.packagingCondition,
    daysUntilExpiry: item.daysUntilExpiry, status: item.status, priority: item.priority,
    action: { code: selection.action, label: actionLabels[selection.action], description },
    reasons: selection.reasonCodes.map((code) => item.evidence[code]),
  }
}

async function getInventoryInsights(userId, { useAI = false } = {}) {
  const now = new Date()
  const medicines = await Medicine.find({ userId })
    .select('name genericName manufacturer strength form batchNumber quantity expiryDate packagingCondition availableForDonation')
    .sort({ expiryDate: 1, _id: 1 }).lean()
  const recalls = await recallRegistry.loadRecallRegistry()
  const items = medicines.map((medicine) => analyzeMedicine(medicine, now, recalls))
    .sort((a, b) => riskOrder[a.priority] - riskOrder[b.priority] ||
      a.daysUntilExpiry - b.daysUntilExpiry || a.medicineId.localeCompare(b.medicineId))
    .map((item, index) => ({ ...item, ref: `item-${index + 1}` }))
  const summary = inventorySummary(items)
  const focusOptions = availableFocus(summary)
  let selection = {
    focus: focusOptions[0],
    recommendations: items.map((item) => ({
      medicineRef: item.ref, action: item.defaultAction, reasonCodes: Object.keys(item.evidence),
    })),
  }
  let source = 'deterministic'
  let fallbackReason = null
  let notice = items.length ? 'Showing rule-based analysis of your current inventory.' : focusLabels.empty

  if (useAI && items.length) {
    if (!gemini.getGeminiApiKey()) {
      fallbackReason = 'not-configured'
      notice = 'Gemini is not configured. Showing rule-based analysis instead.'
    } else {
      let responseText
      try {
        const model = gemini.createGeminiModel()
        const facts = items.map((item) => ({
          medicineRef: item.ref, quantity: item.quantity, daysUntilExpiry: item.daysUntilExpiry,
          packagingCondition: item.packagingCondition, priority: item.priority,
          allowedActions: item.actions, requiredReason: item.primaryReason,
          allowedReasonCodes: Object.keys(item.evidence),
        }))
        const result = await model.generateContent(
          `Analyze this anonymous medicine inventory for inventory-management review only.
Do not give medical, dosage, substitution, or treatment advice. Do not invent facts.
No tools or inventory changes are available. Choose only the supplied actions and evidence codes.
Return ONLY JSON with exactly these fields:
{"focus":"one allowed focus","recommendations":[{"medicineRef":"item-1","action":"one allowed action","reasonCodes":["requiredReason","other allowed evidence codes"]}]}
Return every medicineRef exactly once. Include its requiredReason. Order critical before
high before medium before low; within a risk level prioritize useful review actions.
Focus must reflect the highest-priority risk: recalled first, then expired, then recall-review, then packaging or urgent,
then expiring, then stock, then stable.
Allowed focus: ${JSON.stringify(focusOptions)}
Inventory totals: ${JSON.stringify(summary)}
Anonymous inventory facts: ${JSON.stringify(facts)}`,
          { timeout: 30000 }
        )
        responseText = result.response.text()
      } catch (error) {
        console.error('Inventory AI request failed:', error.status || error.name)
        fallbackReason = 'unavailable'
        notice = 'Gemini could not complete the analysis. Showing rule-based results instead; check model availability, API configuration, or quota.'
      }
      if (!fallbackReason) {
        try {
          selection = validateAIResponse(JSON.parse(responseText), items, focusOptions)
          source = 'gemini'
          notice = 'Gemini selected evidence-backed review actions. Quantities, dates, risk levels, explanations, and totals were verified against your inventory.'
        } catch (error) {
          console.error('Inventory AI response rejected:', error.name)
          fallbackReason = 'invalid-response'
          notice = 'Gemini returned unsupported or invalid suggestions. They were rejected; showing rule-based analysis instead.'
        }
      }
    }
  }

  const byRef = new Map(items.map((item) => [item.ref, item]))
  return {
    generatedAt: now.toISOString(), source, fallbackReason, notice,
    summary, overview: focusLabels[selection.focus],
    recommendations: selection.recommendations.map((recommendation) =>
      presentRecommendation(byRef.get(recommendation.medicineRef), recommendation)
    ),
  }
}

module.exports = { getInventoryInsights }
