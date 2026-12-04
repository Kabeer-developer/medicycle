const Recall = require('../models/Recall')

async function loadRecallRegistry() {
  try {
    return await Recall.find({ status: 'Active' }).select('-history -sourceKey -referenceKey').lean()
  } catch (error) {
    console.error(`Recall registry lookup failed: ${error.name}`)
    const unavailable = new Error('The recall registry is unavailable. Safety cannot be confirmed; refresh and try again.')
    unavailable.status = 503
    throw unavailable
  }
}

async function attachRecallRegistry(documents) {
  const recalls = await module.exports.loadRecallRegistry()
  for (const medicine of Array.isArray(documents) ? documents : [documents]) {
    medicine.$locals.recalls = recalls
  }
  return documents
}

module.exports = { loadRecallRegistry, attachRecallRegistry }
