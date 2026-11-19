import { bookingState, isDemoPayment, matchesSearch } from './adminModel.js';
import { cinemaDate, venueDateKey, venueTime } from './model.js';

const emptyCapacity = { total: 0, available: 0, held: 0, booked: 0 };

// Quote every field and force spreadsheet formula triggers in text fields to stay literal.
function csvCell(value) {
  let text = value == null ? '' : String(value);
  if (typeof value !== 'number' && /^(?:[\t\r\n]|[\s\p{Cc}\p{Cf}]*[=+\-@＝＋－＠])/u.test(text)) {
    text = "'" + text;
  }
  return '"' + text.replaceAll('"', '""') + '"';
}

function downloadCsv(name, headings, rows) {
  const csv = [headings, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv, '\r\n'], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `ticketbox-${name}-${venueDateKey(new Date())}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function venueTimestamp(value) {
  return value && !Number.isNaN(cinemaDate(value).getTime()) ? `${venueDateKey(value)} ${venueTime(value)}` : '';
}

export function downloadBookingsCsv(bookings) {
  const now = Date.now();
  downloadCsv('bookings', [
    'Booking ID', 'Movie', 'Room', 'Starts (Vietnam time)', 'Booked at (Vietnam time)',
    'Seats', 'Total (VND)', 'Status',
  ], bookings.map(booking => [
    booking.id, booking.movie_title, booking.room_name, venueTimestamp(booking.start_time),
    venueTimestamp(booking.created_at), (booking.seats || []).join(', '),
    booking.total_price, bookingState(booking, now),
  ]));
}

export function downloadPaymentsCsv(payments) {
  downloadCsv('payments', [
    'Payment ID', 'Booking ID', 'Method', 'Status', 'Amount (VND)',
    'Demo', 'Transaction reference', 'Paid at (recorded time)',
  ], payments.map(payment => [
    payment.id, payment.booking_id, payment.method, payment.status, payment.amount,
    isDemoPayment(payment) ? 'Yes' : 'No', payment.transaction_id, payment.paid_at,
  ]));
}

export function screeningsForDay(data, date, query, { includeOvernight = false } = {}) {
  if (!date) return [];
  const inventory = new Map(data.availability.map(entry => [entry.show_id, entry]));
  const dayStartsAt = cinemaDate(`${date}T00:00:00`);
  return data.shows
    .filter(show => {
      const startDate = venueDateKey(show.start_time);
      const overlapsMidnight = includeOvernight && startDate && startDate < date && show.end_time &&
        cinemaDate(show.end_time) > dayStartsAt;
      return (startDate === date || overlapsMidnight) &&
        matchesSearch(query, show.id, show.movie.title, show.room.name, venueTime(show.start_time));
    })
    .sort((a, b) => cinemaDate(a.start_time) - cinemaDate(b.start_time) || a.id - b.id)
    .map(show => ({ ...show, capacity: inventory.get(show.id) ?? emptyCapacity }));
}

export function screeningSales(data) {
  const showByBooking = new Map(data.bookings.map(booking => [booking.id, booking.show_id]));
  const paidByShow = new Map();
  for (const payment of data.payments) {
    if (payment.status !== 'PAID' || isDemoPayment(payment)) continue;
    const showId = showByBooking.get(payment.booking_id);
    if (showId == null) continue;
    paidByShow.set(showId, (paidByShow.get(showId) ?? 0) + Number(payment.amount));
  }
  return paidByShow;
}

export function screeningStatus(capacity) {
  if (!capacity.total) return 'No seats generated';
  if (capacity.booked === capacity.total) return 'Sold out';
  if (!capacity.available) return 'Remaining seats held';
  return 'Seats available';
}
