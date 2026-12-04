const gemini = require('../config/gemini')
const { normalizedStrength: normalize } = require('../utils/matching')

function occurrences(text, phrase) {
  const found = []
  let start = 0
  while (start < text.length) {
    const index = text.indexOf(phrase, start)
    if (index < 0) break
    const before = text[index - 1] || ''
    const after = text[index + phrase.length] || ''
    if (!/[\p{L}\p{N}]/u.test(before) && !/[\p{L}\p{N}]/u.test(after)) found.push(index)
    start = index + phrase.length
  }
  return found
}

function evidenceFor(query, listings) {
  const text = normalize(query)
  const options = { name: [], strength: [], form: [], quantity: [] }
  const spans = []
  function add(field, value, phrase) {
    const positions = occurrences(text, phrase)
    if (!positions.length) return
    let option = options[field].find((item) => JSON.stringify(item.value) === JSON.stringify(value))
    if (!option) {
      option = { ref: `${field}-${options[field].length + 1}`, value }
      options[field].push(option)
    }
    positions.forEach((start) => spans.push({ start, end: start + phrase.length, ref: option.ref }))
  }
  for (const { medicine } of listings) {
    for (const [field, matchBy] of [['name', 'Brand'], ['genericName', 'Generic']]) {
      if (medicine[field]) {
        const key = normalize(medicine[field])
        // Differently cased copies of the same label are one option.
        const existing = options.name.find((item) =>
          item.value.matchBy === matchBy && normalize(item.value.medicineName) === key)
        add('name', existing?.value || { medicineName: medicine[field], matchBy }, key)
      }
    }
    const key = normalize(medicine.strength)
    const existing = options.strength.find((item) => normalize(item.value) === key)
    add('strength', existing?.value || medicine.strength, key)
  }
  for (const form of ['Tablet', 'Capsule', 'Liquid', 'Injection', 'Topical']) {
    add('form', form, form.toLowerCase())
    if (['Tablet', 'Capsule', 'Injection'].includes(form)) add('form', form, `${form.toLowerCase()}s`)
  }
  const quantities = [...text.matchAll(/\b(?:quantity|qty|need|want|find)\s*:?\s*(\d+)\b(?!\s*(?:mcg|mg|ml|iu|g|%))/g),
    ...text.matchAll(/\b(\d+)\s+(?:units?|tablets?|capsules?)\b/g)]
  const packUnits = /\b(?:packs?|boxes?|bottles?|strips?)\b/i.test(query)
  for (const match of packUnits ? [] : quantities) {
    const quantity = Number(match[1])
    if (!Number.isSafeInteger(quantity) || quantity <= 0) continue
    const start = match.index + match[0].indexOf(match[1])
    let option = options.quantity.find((item) => item.value === quantity)
    if (!option) {
      option = { ref: `quantity-${options.quantity.length + 1}`, value: quantity }
      options.quantity.push(option)
    }
    spans.push({ start, end: start + match[1].length, ref: option.ref })
  }
  // Only anonymous evidence references and an allowlist of grammar words can leave the server.
  const grammar = new Set(['i', 'need', 'want', 'find', 'looking', 'for', 'please', 'of', 'with', 'at', 'strength', 'form', 'quantity', 'qty', 'units', 'unit', 'and', 'or'])
  const segments = []
  const ordered = spans.sort((a, b) => a.start - b.start || b.end - a.end || a.ref.localeCompare(b.ref))
  let cursor = 0
  function words(value) {
    return (value.match(/[a-z]+/g) || []).filter((word) => grammar.has(word))
  }
  for (const span of ordered) {
    if (span.start < cursor) continue
    segments.push(...words(text.slice(cursor, span.start)), span.ref)
    cursor = span.end
  }
  segments.push(...words(text.slice(cursor)))
  return { options, segments }
}

function validateSelection(value, options) {
  const keys = ['name', 'strength', 'form', 'quantity']
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== keys.length || keys.some((key) => !Object.hasOwn(value, key))) {
    throw new Error('Invalid matching filter response.')
  }
  for (const key of keys) {
    if (value[key] !== null && !options[key].some((option) => option.ref === value[key])) {
      throw new Error('Unsupported matching filter evidence.')
    }
  }
  return value
}

async function interpretQuery(query, listings, useAI) {
  const { options, segments } = evidenceFor(query, listings)
  let selection = Object.fromEntries(Object.entries(options)
    .map(([key, choices]) => [key, choices.length === 1 ? choices[0].ref : null]))
  let source = 'deterministic'
  let fallbackReason = null
  const unsupported = /\b(?:not|except|without|avoid|instead|substitut\w*|alternativ\w*|equivalen\w*|dose|dosage)\b/i.test(query)
  let notice = 'Extracted explicit label text and unit counts only. Review every field and fill missing details before requesting matching results.'
  if (unsupported) {
    selection = { name: null, strength: null, form: null, quantity: null }
    notice = 'Negation, alternatives, equivalence, or dosing requests cannot be interpreted safely. Enter the exact label requirements yourself; no medicine substitution is offered.'
  } else if (useAI && options.name.length) {
    if (!gemini.getGeminiApiKey()) fallbackReason = 'not-configured'
    else {
      let responseText
      try {
        const result = await gemini.createGeminiModel().generateContent(
          `Extract literal search filters from anonymous evidence references. Do not infer medical suitability, equivalence, substitutions or doses.
Return ONLY JSON with exactly four keys: {"name":null,"strength":null,"form":null,"quantity":null}.
Each value must be one reference from its allowed field or null. Use null when ambiguous or missing.
No medicine names, strength values, unit counts, raw query, account or location data are provided.
Anonymous sentence: ${JSON.stringify(segments)}
Allowed references: ${JSON.stringify(Object.fromEntries(Object.entries(options).map(([key, choices]) => [key, choices.map((item) => item.ref)])))}`,
          { timeout: 30000 }
        )
        responseText = result.response.text()
      } catch (error) {
        console.error('Matching filter AI request failed:', error.status || error.name)
        fallbackReason = 'unavailable'
      }
      if (!fallbackReason) {
        try {
          selection = validateSelection(JSON.parse(responseText), options)
          source = 'gemini'
        } catch (error) {
          console.error('Matching filter AI response rejected:', error.name)
          fallbackReason = 'invalid-response'
        }
      }
    }
  } else if (useAI) {
    notice = 'No explicit eligible catalogue label was recognized, so Gemini was not called. Enter the exact brand or generic label, strength and form yourself.'
  }
  if (fallbackReason) notice = `Gemini ${{
    'not-configured': 'is not configured', unavailable: 'was unavailable', 'invalid-response': 'returned invalid or unsupported filters',
  }[fallbackReason]}. Showing deterministic extraction instead. Review all fields before searching.`
  if (/\b(?:packs?|boxes?|bottles?|strips?)\b/i.test(query)) {
    notice += ' Pack sizes are not converted to recorded units. Enter the required unit count yourself.'
  }
  const selected = (key) => options[key].find((item) => item.ref === selection[key])?.value ?? null
  const name = selected('name')
  return {
    source, fallbackReason, notice, requiresConfirmation: true,
    criteria: {
      medicineName: name?.medicineName ?? '', matchBy: name?.matchBy ?? 'Brand',
      strength: selected('strength') ?? '', form: selected('form') ?? '', quantity: selected('quantity'),
    },
    ambiguousFields: Object.entries(options).filter(([, choices]) => choices.length > 1).map(([key]) => key),
    missingFields: Object.keys(options).filter((key) => selected(key) === null),
  }
}

module.exports = { interpretQuery }
