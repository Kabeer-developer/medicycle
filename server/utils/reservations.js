function activeReservations(listing, now = new Date()) {
  return (listing.reservations || []).filter((reservation) =>
    reservation.status === 'Active' && new Date(reservation.expiresAt).getTime() > now.getTime()
  )
}

function reservedQuantity(listing, now = new Date()) {
  return activeReservations(listing, now).reduce((total, reservation) => total + reservation.quantity, 0)
}

function availableQuantity(listing, now = new Date()) {
  return Math.max(0, listing.quantity - reservedQuantity(listing, now))
}

module.exports = { activeReservations, reservedQuantity, availableQuantity }
