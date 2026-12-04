const User = require('../models/User')
const UserLocation = require('../models/UserLocation')
const { approximateCoordinates, invalidLocation } = require('../utils/location')

function fail(message, status) {
  const error = new Error(message)
  error.status = status
  throw error
}

async function account(userId, activeOnly = false) {
  const user = await User.findById(userId).select('status').lean()
  if (!user) fail('Account not found.', 404)
  if (activeOnly && user.status !== 'active') fail('An active account is required to save or share a location.', 403)
}

function present(location) {
  return location ? {
    latitude: location.latitude, longitude: location.longitude, sharingEnabled: location.sharingEnabled,
    updatedAt: location.updatedAt, version: location.__v,
  } : null
}

function validateData(data, fields) {
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      Object.keys(data).some((key) => !fields.includes(key))) invalidLocation('Unsupported location fields.')
}

function validateVersion(version) {
  if (!Number.isSafeInteger(version) || version < 0) invalidLocation('A valid saved location version is required. Refresh location settings.')
}

async function getLocation(userId) {
  await account(userId)
  return { location: present(await UserLocation.findById(userId).lean()) }
}

async function saveLocation(userId, data) {
  await account(userId, true)
  validateData(data, ['latitude', 'longitude', 'sharingEnabled', 'version'])
  const coordinates = approximateCoordinates(data.latitude, data.longitude)
  if (typeof data.sharingEnabled !== 'boolean') invalidLocation('Choose whether to share your approximate area.')
  let location
  if (data.version === null) {
    try {
      location = await UserLocation.create({ _id: userId, ...coordinates, sharingEnabled: data.sharingEnabled })
    } catch (error) {
      if (error.code === 11000) fail('Location already exists or changed. Refresh before saving.', 409)
      throw error
    }
  } else {
    validateVersion(data.version)
    location = await UserLocation.findOneAndUpdate({ _id: userId, __v: data.version }, {
      $set: { ...coordinates, sharingEnabled: data.sharingEnabled }, $inc: { __v: 1 },
    }, { returnDocument: 'after', runValidators: true }).lean()
    if (!location) fail('Location changed or was removed. Refresh before saving.', 409)
  }
  return { location: present(location) }
}

async function setLocationSharing(userId, data) {
  validateData(data, ['sharingEnabled', 'version'])
  if (typeof data.sharingEnabled !== 'boolean') invalidLocation('Sharing must be true or false.')
  validateVersion(data.version)
  // Privacy removal remains available even if an account has been suspended.
  await account(userId, data.sharingEnabled)
  const location = await UserLocation.findOneAndUpdate({ _id: userId, __v: data.version }, {
    $set: { sharingEnabled: data.sharingEnabled }, $inc: { __v: 1 },
  }, { returnDocument: 'after', runValidators: true }).lean()
  if (!location) fail('Location changed or was removed. Refresh before changing sharing.', 409)
  return { location: present(location) }
}

async function deleteLocation(userId) {
  await account(userId)
  await UserLocation.deleteOne({ _id: userId })
  return { location: null }
}

module.exports = { getLocation, saveLocation, setLocationSharing, deleteLocation }
