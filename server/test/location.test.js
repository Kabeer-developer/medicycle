const assert = require('node:assert/strict')
const { test } = require('node:test')
const { approximateCoordinates, distanceKm } = require('../utils/location')

test('location inputs require finite numeric geographic coordinates and are rounded before storage', () => {
  assert.deepEqual(approximateCoordinates(12.971634, 77.594566), { latitude: 12.97, longitude: 77.59 })
  assert.deepEqual(approximateCoordinates(-33.86882, 151.209296), { latitude: -33.87, longitude: 151.21 })
  assert.deepEqual(approximateCoordinates(0, 0), { latitude: 0, longitude: 0 })
  assert.deepEqual(approximateCoordinates(90, -180), { latitude: 90, longitude: -180 })
  for (const [latitude, longitude] of [
    [90.00001, 0], [-90.00001, 0], [0, 180.00001], [0, -180.00001],
    [NaN, 0], [0, Infinity], [null, 0], [0, undefined], ['12', 77], [true, 0], [[], 0], [{}, 0],
  ]) assert.throws(() => approximateCoordinates(latitude, longitude), (error) => error.status === 400)
})

test('great-circle distance handles known measurements, poles, antipodes, and the date line', () => {
  const point = (latitude, longitude) => ({ latitude, longitude })
  assert.equal(distanceKm(point(0, 0), point(0, 0)), 0)
  assert.ok(Math.abs(distanceKm(point(0, 0), point(0, 1)) - 111.19508) < 0.00001)
  const london = point(51.5074, -0.1278)
  const newYork = point(40.7128, -74.006)
  assert.ok(Math.abs(distanceKm(london, newYork) - 5570.23) < 0.1)
  assert.equal(distanceKm(london, newYork), distanceKm(newYork, london))
  assert.ok(Math.abs(distanceKm(point(0, 179.9), point(0, -179.9)) - 22.239016) < 0.0001)
  assert.ok(distanceKm(point(90, 0), point(90, 180)) < 0.000001)
  assert.ok(Math.abs(distanceKm(point(0, 0), point(0, 180)) - 20015.114442) < 0.00001)
})
