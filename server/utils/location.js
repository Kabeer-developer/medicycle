function invalidLocation(message) {
  const error = new Error(message)
  error.status = 400
  throw error
}

function approximateCoordinates(latitude, longitude) {
  if (typeof latitude !== 'number' || !Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      typeof longitude !== 'number' || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    invalidLocation('Latitude must be a number from -90 to 90 and longitude from -180 to 180.')
  }
  return { latitude: Number(latitude.toFixed(2)), longitude: Number(longitude.toFixed(2)) }
}

function distanceKm(origin, destination) {
  const radians = (value) => value * Math.PI / 180
  const latitudeDelta = radians(destination.latitude - origin.latitude)
  const longitudeDelta = radians(destination.longitude - origin.longitude)
  const a = Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(origin.latitude)) * Math.cos(radians(destination.latitude)) *
    Math.sin(longitudeDelta / 2) ** 2
  return 6371.0088 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, a))))
}

module.exports = { approximateCoordinates, distanceKm, invalidLocation }
