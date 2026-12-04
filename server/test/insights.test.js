const assert = require('node:assert/strict')
const { test, beforeEach } = require('node:test')
const express = require('express')
const Medicine = require('../models/Medicine')
const gemini = require('../config/gemini')
const { DAY_MS } = require('../utils/expiry')
const { getInventoryInsights } = require('../services/insightService')
const insightRoutes = require('../routes/insightRoutes')
const { generateAccessToken } = require('../utils/jwtUtils')
const { errorHandler } = require('../middleware/errorHandler')
const recallRegistry = require('../services/recallRegistry')
beforeEach((t) => t.mock.method(recallRegistry, 'loadRecallRegistry', async () => []))

const userId = '507f1f77bcf86cd799439011'
const otherUserId = '507f1f77bcf86cd799439099'
const now = Date.UTC(2026, 11, 3, 10)
const inventory = () => [
  [-1, 4, 'Sealed'], [40, 3, 'Damaged'], [5, 8, 'Sealed'],
  [20, 2, 'Open'], [90, 10, 'Sealed'], [-2, 0, 'Sealed'],
].map(([days, quantity, packagingCondition], index) => ({
  _id: `507f1f77bcf86cd79943902${index}`,
  name: `Private medicine ${index + 1}`,
  expiryDate: new Date(Date.UTC(2026, 11, 3) + days * DAY_MS),
  quantity, packagingCondition, availableForDonation: true,
}))

function mockInventory(t, getInventory = inventory) {
  t.mock.timers.enable({ apis: ['Date'], now })
  return t.mock.method(Medicine, 'find', (query) => {
    assert.deepEqual(query, { userId })
    return {
      select: () => ({ sort: () => ({ lean: async () => getInventory() }) }),
    }
  })
}

function validSelection(facts) {
  return {
    focus: 'expired',
    recommendations: facts.map((fact) => ({
      medicineRef: fact.medicineRef,
      action: fact.allowedActions[0],
      reasonCodes: [fact.requiredReason],
    })),
  }
}

function mockAI(t, transform = validSelection) {
  let prompt
  t.mock.method(gemini, 'getGeminiApiKey', () => 'test-key')
  const generate = t.mock.fn(async (value, options) => {
    prompt = value
    assert.equal(options.timeout, 30000)
    const facts = JSON.parse(prompt.split('Anonymous inventory facts: ')[1])
    const selection = transform(facts)
    return { response: { text: () => typeof selection === 'string' ? selection : JSON.stringify(selection) } }
  })
  t.mock.method(gemini, 'createGeminiModel', () => ({ generateContent: generate }))
  return { generate, getPrompt: () => prompt }
}

test('rule-based insights use actual dates and stock, with critical risks first and no AI call', async (t) => {
  mockInventory(t)
  const provider = t.mock.method(gemini, 'createGeminiModel', () => {
    throw new Error('A rule-based analysis must not call AI')
  })
  const result = await getInventoryInsights(userId)
  assert.equal(result.source, 'deterministic')
  assert.deepEqual(result.summary, {
    totalMedicines: 6, stockedMedicines: 5, totalUnits: 27,
    expiredMedicines: 1, expiredUnits: 4, expiringMedicines: 2, expiringUnits: 10,
    urgentMedicines: 1, damagedMedicines: 1, outOfStock: 1,
    recalledMedicines: 0, possibleRecallMedicines: 0,
  })
  assert.deepEqual(result.recommendations.map((item) => item.priority),
    ['critical', 'high', 'high', 'medium', 'low', 'low'])
  const expired = result.recommendations[0]
  assert.equal(expired.name, 'Private medicine 1')
  assert.equal(expired.action.code, 'safe-disposal')
  assert.match(expired.action.description, /Do not use or donate/)
  assert.match(expired.reasons[0], /passed 1 day/)
  const damaged = result.recommendations.find((item) => item.packagingCondition === 'Damaged')
  assert.equal(damaged.action.code, 'check-packaging')
  assert.match(damaged.reasons[0], /damaged/)
  assert.equal(provider.mock.callCount(), 0)
})

test('empty inventory returns useful empty insights without contacting Gemini', async (t) => {
  mockInventory(t, () => [])
  const provider = t.mock.method(gemini, 'createGeminiModel', () => { throw new Error('Unexpected AI call') })
  const result = await getInventoryInsights(userId, { useAI: true })
  assert.equal(result.summary.totalMedicines, 0)
  assert.deepEqual(result.recommendations, [])
  assert.match(result.overview, /Add medicines/)
  assert.equal(provider.mock.callCount(), 0)
})

test('Gemini receives anonymous facts and can reorder only within risk levels', async (t) => {
  mockInventory(t)
  const ai = mockAI(t, (facts) => {
    const selection = validSelection(facts)
    ;[selection.recommendations[1], selection.recommendations[2]] =
      [selection.recommendations[2], selection.recommendations[1]]
    const stable = facts.find((fact) => fact.requiredReason === 'STABLE_EXPIRY')
    selection.recommendations.find((item) => item.medicineRef === stable.medicineRef).action = 'review-donation'
    return selection
  })
  const result = await getInventoryInsights(userId, { useAI: true })
  assert.equal(result.source, 'gemini')
  assert.equal(result.fallbackReason, null)
  assert.equal(result.recommendations[1].name, 'Private medicine 2')
  assert.equal(result.recommendations[0].priority, 'critical')
  assert.match(result.recommendations.find((item) => item.action.code === 'review-donation')
    .action.description, /do not guarantee eligibility/)
  for (const medicine of inventory()) {
    assert.equal(ai.getPrompt().includes(medicine.name), false)
    assert.equal(ai.getPrompt().includes(String(medicine._id)), false)
  }
  assert.equal(ai.getPrompt().includes(userId), false)
})

test('missing configuration and provider failure return explicit deterministic fallbacks', async (t) => {
  mockInventory(t)
  const key = t.mock.method(gemini, 'getGeminiApiKey', () => null)
  const notConfigured = await getInventoryInsights(userId, { useAI: true })
  assert.equal(notConfigured.fallbackReason, 'not-configured')
  key.mock.mockImplementation(() => 'test-key')
  t.mock.method(gemini, 'createGeminiModel', () => ({
    generateContent: async () => { throw new Error('Simulated API outage') },
  }))
  const log = t.mock.method(console, 'error', () => {})
  const failed = await getInventoryInsights(userId, { useAI: true })
  assert.equal(failed.source, 'deterministic')
  assert.equal(failed.fallbackReason, 'unavailable')
  assert.deepEqual(failed.summary, notConfigured.summary)
  assert.deepEqual(failed.recommendations, notConfigured.recommendations)
  assert.equal(log.mock.callCount(), 1)
})

test('unsupported references, actions, evidence, priorities, and malformed AI output are rejected', async (t) => {
  mockInventory(t)
  let mutate = () => '{not json'
  mockAI(t, (facts) => mutate(validSelection(facts)))
  t.mock.method(console, 'error', () => {})
  const mutations = [
    () => '{not json',
    (result) => ({ ...result, summary: 'Invented facts' }),
    (result) => { result.recommendations[0].medicineRef = 'foreign-medicine'; return result },
    (result) => { result.recommendations[1] = result.recommendations[0]; return result },
    (result) => { result.recommendations.pop(); return result },
    (result) => { result.recommendations[0].action = 'review-donation'; return result },
    (result) => { result.recommendations[0].reasonCodes = ['STABLE_EXPIRY']; return result },
    (result) => { result.recommendations[0].reasonCodes.push('INVENTED_REASON'); return result },
    (result) => { result.recommendations[0].reasonCodes.push(['HAS_STOCK']); return result },
    (result) => { result.recommendations.reverse(); return result },
    (result) => { result.recommendations[0].quantity = 0; return result },
    (result) => { result.focus = 'stock'; return result },
  ]
  const expected = await getInventoryInsights(userId)
  for (mutate of mutations) {
    const result = await getInventoryInsights(userId, { useAI: true })
    assert.equal(result.source, 'deterministic')
    assert.equal(result.fallbackReason, 'invalid-response')
    assert.deepEqual(result.recommendations, expected.recommendations)
  }
})

test('new analyses reflect quantity and expiry edits; database errors are not disguised as AI fallbacks', async (t) => {
  const medicines = inventory()
  mockInventory(t, () => medicines)
  const before = await getInventoryInsights(userId)
  medicines[0].quantity = 0
  medicines[2].expiryDate = new Date(Date.UTC(2027, 5, 1))
  const after = await getInventoryInsights(userId)
  assert.equal(before.summary.expiredMedicines, 1)
  assert.equal(after.summary.expiredMedicines, 0)
  assert.equal(after.summary.urgentMedicines, 0)
  assert.equal(after.summary.outOfStock, 2)
  medicines[0].quantity = -1
  await assert.rejects(getInventoryInsights(userId), /invalid quantity/)
  medicines[0].quantity = 0
  medicines[1].expiryDate = 'invalid'
  await assert.rejects(getInventoryInsights(userId), /Invalid expiry date/)
})

test('insights endpoints authenticate, ignore submitted inventory changes, and never write inventory', async (t) => {
  const medicines = inventory()
  const snapshot = structuredClone(medicines)
  const query = mockInventory(t, () => medicines)
  const ai = mockAI(t)
  for (const method of ['create', 'updateOne', 'updateMany', 'deleteOne', 'findOneAndUpdate', 'bulkWrite']) {
    t.mock.method(Medicine, method, () => { throw new Error('Insights must never modify inventory') })
  }
  t.mock.method(Medicine.prototype, 'save', () => { throw new Error('Insights must never save inventory') })
  const app = express()
  app.use(express.json())
  app.use('/api/insights', insightRoutes)
  app.use(errorHandler)
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const url = `http://127.0.0.1:${server.address().port}/api/insights`
  assert.equal((await fetch(url)).status, 401)
  assert.equal((await fetch(`${url}/generate`, { method: 'POST' })).status, 401)
  const headers = { Authorization: `Bearer ${generateAccessToken(userId, 'user')}`, 'Content-Type': 'application/json' }
  const local = await fetch(url, { headers })
  assert.equal(local.status, 200)
  assert.equal((await local.json()).source, 'deterministic')
  assert.equal(ai.generate.mock.callCount(), 0)
  const generated = await fetch(`${url}/generate`, {
    method: 'POST', headers,
    body: JSON.stringify({ userId: otherUserId, updates: [{ medicineId: medicines[0]._id, quantity: 0 }] }),
  })
  assert.equal(generated.status, 200)
  assert.equal(generated.headers.get('cache-control'), 'no-store')
  assert.equal((await generated.json()).source, 'gemini')
  assert.equal(query.mock.callCount(), 2)
  assert.deepEqual(medicines, snapshot)
})

test('shared Gemini configuration preserves scanner extraction, key precedence, and image input', async (t) => {
  const { GoogleGenerativeAI } = require('@google/generative-ai')
  const { extractMedicineInfo } = require('../services/scannerService')
  const previous = {
    GOOGLE_API_KEY: process.env.GOOGLE_API_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_MODEL: process.env.GEMINI_MODEL,
  }
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  })
  process.env.GOOGLE_API_KEY = 'test-google'
  process.env.GEMINI_API_KEY = 'test-gemini'
  process.env.GEMINI_MODEL = 'test-model'
  t.mock.method(GoogleGenerativeAI.prototype, 'getGenerativeModel', function (config) {
    assert.equal(this.apiKey, 'test-google')
    assert.equal(config.model, 'test-model')
    assert.equal(config.generationConfig.responseMimeType, 'application/json')
    return {
      generateContent: async (parts) => {
        assert.equal(parts[1].inlineData.mimeType, 'image/jpeg')
        assert.equal(parts[1].inlineData.data, Buffer.from('local-image').toString('base64'))
        return { response: { text: () => JSON.stringify({
          name: 'Example', expiryDate: '07/2027', confidence: 0, ocrText: 'Example',
        }) } }
      },
    }
  })
  const result = await extractMedicineInfo('local', '', Buffer.from('local-image'), 'image/jpg')
  assert.equal(result.extractionMethod, 'gemini-vision')
  assert.equal(result.expiryDate, '2027-07-31')
  assert.equal(result.confidence, 0)
})
