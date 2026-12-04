const mongoose = require('mongoose')

const schema = new mongoose.Schema({
  _id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  latitude: { type: Number, required: true, min: -90, max: 90 },
  longitude: { type: Number, required: true, min: -180, max: 180 },
  sharingEnabled: { type: Boolean, default: false, required: true },
}, { timestamps: true, optimisticConcurrency: true })

module.exports = mongoose.model('UserLocation', schema)
