function normalizedLabel(value) {
  return value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
}

function normalizedStrength(value) {
  return normalizedLabel(value).replace(/(\d)\s*(mcg|mg|ml|iu|g|%)(?![a-z])/g, '$1 $2')
    .replace(/\s*\/\s*/g, '/')
}

module.exports = { normalizedLabel, normalizedStrength }
