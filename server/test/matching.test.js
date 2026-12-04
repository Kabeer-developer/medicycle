const assert = require('node:assert/strict')
const { test } = require('node:test')
const gemini = require('../config/gemini')
const { interpretQuery } = require('../services/matchingQuery')

const listings = [{
  medicine: { name: 'Example medicine', genericName: 'Example generic', strength: '10 mg', form: 'Tablet' },
}]
const query = 'Please find 5 tablets of Example medicine 10mg'
const expected = { medicineName: 'Example medicine', matchBy: 'Brand', strength: '10 mg', form: 'Tablet', quantity: 5 }
const refs = { name: 'name-1', strength: 'strength-1', form: 'form-1', quantity: 'quantity-1' }

function mockAI(t, transform = () => refs) {
  t.mock.method(gemini, 'getGeminiApiKey', () => 'synthetic-key')
  const generate = t.mock.fn(async (prompt, options) => {
    assert.equal(options.timeout, 30000)
    const value = await transform(prompt)
    return { response: { text: () => typeof value === 'string' ? value : JSON.stringify(value) } }
  })
  t.mock.method(gemini, 'createGeminiModel', () => ({ generateContent: generate }))
  return generate
}

test('literal extraction works without AI, including generic labels, spacing, ambiguity and missing evidence', async (t) => {
  const provider = t.mock.method(gemini, 'createGeminiModel', () => { throw new Error('Unexpected provider call') })
  const data = await interpretQuery(query, listings, false)
  assert.deepEqual(data.criteria, expected)
  assert.equal(data.requiresConfirmation, true)
  assert.equal(data.source, 'deterministic')
  assert.equal(data.matches, undefined)
  assert.deepEqual(data.missingFields, [])
  assert.deepEqual((await interpretQuery('Need 5 tablets of Example generic 10 mg', listings, false)).criteria,
    { ...expected, medicineName: 'Example generic', matchBy: 'Generic' })
  const ambiguous = await interpretQuery('Find 5 or 10 units of Example medicine 10 mg Tablet', listings, false)
  assert.equal(ambiguous.criteria.quantity, null)
  assert.deepEqual(ambiguous.ambiguousFields, ['quantity'])
  const incomplete = await interpretQuery('Find Example medicine 10 mg', listings, false)
  assert.equal(incomplete.criteria.quantity, null)
  assert.equal(incomplete.criteria.form, '')
  assert.equal((await interpretQuery('Example medicine plus 10 mg Tablet', [], true)).criteria.medicineName, '')
  assert.equal(provider.mock.callCount(), 0)
})

test('Gemini receives anonymous references and grammar only; returned filters are catalogue-backed and require confirmation', async (t) => {
  const generate = mockAI(t, (prompt) => {
    for (const secret of ['Example medicine', 'Example generic', '10 mg', '10mg', 'private@example.test', '12.34567', 'private-note', '5 tablets']) {
      assert.equal(prompt.includes(secret), false, secret)
    }
    const sentence = JSON.parse(prompt.split('Anonymous sentence: ')[1].split('\nAllowed references: ')[0])
    assert.ok(sentence.includes('name-1'))
    assert.ok(sentence.includes('quantity-1'))
    assert.ok(sentence.every((item) => /^(?:name|strength|quantity|form)-\d+$/.test(item) ||
      ['please', 'find', 'of', 'for', 'with', 'at'].includes(item)))
    return refs
  })
  const data = await interpretQuery(`${query} private@example.test 12.34567 private-note`, listings, true)
  assert.equal(generate.mock.callCount(), 1)
  assert.equal(data.source, 'gemini')
  assert.equal(data.fallbackReason, null)
  assert.equal(data.requiresConfirmation, true)
  assert.deepEqual(data.criteria, expected)
  assert.equal(data.matches, undefined)
})

test('AI is optional and not-configured and unavailable providers explicitly fall back to deterministic extraction', async (t) => {
  const key = t.mock.method(gemini, 'getGeminiApiKey', () => '')
  const provider = t.mock.method(gemini, 'createGeminiModel', () => { throw new Error('Synthetic provider outage') })
  const missing = await interpretQuery(query, listings, true)
  assert.equal(missing.fallbackReason, 'not-configured')
  assert.equal(provider.mock.callCount(), 0)
  assert.deepEqual(missing.criteria, expected)
  key.mock.mockImplementation(() => 'synthetic-key')
  const unavailable = await interpretQuery(query, listings, true)
  assert.equal(unavailable.source, 'deterministic')
  assert.equal(unavailable.fallbackReason, 'unavailable')
  assert.match(unavailable.notice, /Showing deterministic extraction/)
  assert.deepEqual(unavailable.criteria, expected)
})

test('malformed, extra-field and invented AI filters are rejected rather than displayed', async (t) => {
  let response
  mockAI(t, () => response)
  for (const value of [
    'not-json', null, [], {}, { ...refs, name: 'invented-medicine' }, { ...refs, name: 'strength-1' },
    { ...refs, quantity: 50 }, { ...refs, explanation: 'Use an alternative drug.' },
  ]) {
    response = value
    const data = await interpretQuery(query, listings, true)
    assert.equal(data.fallbackReason, 'invalid-response', JSON.stringify(value))
    assert.equal(data.source, 'deterministic')
    assert.deepEqual(data.criteria, expected)
    assert.equal(JSON.stringify(data).includes('Use an alternative drug'), false)
  }
})

test('unsupported substitution or negation requests never call AI or populate suggested medicine filters', async (t) => {
  const provider = mockAI(t)
  for (const prefix of ['not', 'instead of', 'alternative to', 'equivalent to', 'avoid', 'dosage for']) {
    const data = await interpretQuery(`${prefix} ${query}`, listings, true)
    assert.equal(data.criteria.medicineName, '')
    assert.equal(data.criteria.strength, '')
    assert.equal(data.criteria.quantity, null)
    assert.match(data.notice, /cannot be interpreted safely/)
    assert.equal(data.requiresConfirmation, true)
  }
  const pack = await interpretQuery('Need 5 packs of 10 tablets Example medicine 10 mg', listings, false)
  assert.equal(pack.criteria.quantity, null)
  assert.match(pack.notice, /Pack sizes are not converted/)
  assert.equal(provider.mock.callCount(), 0)
})
