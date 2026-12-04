function getGeminiApiKey() {
  return process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY
}

function createGeminiModel() {
  const apiKey = getGeminiApiKey()
  if (!apiKey) throw new Error('Gemini API is not configured')
  const { GoogleGenerativeAI } = require('@google/generative-ai')
  return new GoogleGenerativeAI(apiKey).getGenerativeModel({
    model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
    generationConfig: { responseMimeType: 'application/json' },
  })
}

module.exports = { getGeminiApiKey, createGeminiModel }
