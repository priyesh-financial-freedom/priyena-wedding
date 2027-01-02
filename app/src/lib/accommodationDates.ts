/** Check-in is inclusive, check-out is exclusive, so same-day turnover never overlaps. */
export function staysOverlap(checkIn: string, checkOut: string, otherIn: string, otherOut: string): boolean {
  return Boolean(checkIn && checkOut && otherIn && otherOut && checkIn < checkOut && otherIn < otherOut && checkIn < otherOut && otherIn < checkOut);
}
