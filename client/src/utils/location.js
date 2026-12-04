export function getApproximateDeviceLocation() {
  return new Promise((resolve, reject) => {
    if (!window.isSecureContext || !navigator.geolocation) {
      reject(new Error('Device location requires HTTPS or localhost and browser location support. Use a saved area, enter an area in location settings, or browse without location.'))
      return
    }
    navigator.geolocation.getCurrentPosition((position) => {
      const { latitude, longitude } = position.coords
      if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
          !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
        reject(new Error('The device returned invalid coordinates. Try again or use a saved approximate area.'))
        return
      }
      resolve({ latitude: Number(latitude.toFixed(2)), longitude: Number(longitude.toFixed(2)) })
    }, (error) => {
      const messages = {
        1: 'Location permission was denied. You can change browser permissions, use a saved area, or keep browsing without location.',
        2: 'Device location is unavailable. Try again, use a saved area, or keep browsing without location.',
        3: 'Device location timed out. Try again, use a saved area, or keep browsing without location.',
      }
      reject(new Error(messages[error.code] || 'Unable to access device location. Use a saved area or browse without location.'))
    }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 })
  })
}
