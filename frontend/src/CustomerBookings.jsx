import { useEffect, useState } from 'react';
import { CalendarPlus } from 'lucide-react';
import AdmissionPass from './AdmissionPass.jsx';
import { BookingCard } from './components.jsx';
import { downloadBookingCalendar } from './bookingCalendar.js';
import { cinemaDate, effectiveBookingStatus } from './model.js';
import './customer-bookings.css';

const statuses = [
  ['ALL', 'All statuses'], ['CONFIRMED', 'Confirmed'], ['PENDING', 'Awaiting payment'],
  ['CANCELLED', 'Cancelled'], ['EXPIRED', 'Expired'],
];

export default function CustomerBookings({ bookings, token, busy, onCancel, onResume }) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('ALL');
  const [sort, setSort] = useState('recent');
  const [, refreshClock] = useState(0);
  const now = Date.now();

  useEffect(() => {
    const deadline = bookings.reduce((soonest, booking) => {
      const expiry = booking.status === 'PENDING' && booking.expires_at
        ? new Date(booking.expires_at).getTime() : 0;
      const screening = booking.status === 'CONFIRMED' && booking.start_time
        ? cinemaDate(booking.start_time).getTime() : 0;
      return Math.min(soonest, expiry > now ? expiry : Infinity, screening > now ? screening : Infinity);
    }, Infinity);
    if (!Number.isFinite(deadline)) return;
    const delay = Math.max(1, Math.min(2147483647, deadline - Date.now() + 10));
    const timer = window.setTimeout(() => refreshClock(value => value + 1), delay);
    return () => window.clearTimeout(timer);
  }, [bookings, now]);

  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matching = [...bookings].reverse().filter(booking => {
    const reference = String(booking.id);
    const fields = [booking.movie_title, booking.room_name, ...(booking.seats || [])];
    return (status === 'ALL' || effectiveBookingStatus(booking, now) === status)
      && terms.every(term => {
        const ref = term.match(/^#?0*(\d+)$/)?.[1];
        return (ref && (term.startsWith('#') ? ref === reference : reference.includes(ref)))
          || fields.some(field => String(field || '').toLowerCase().includes(term));
      });
  });
  if (sort === 'screening') {
    const screeningTime = booking => {
      const start = booking.start_time ? cinemaDate(booking.start_time).getTime() : 0;
      return start > now ? start : Number.MAX_SAFE_INTEGER;
    };
    matching.sort((first, second) => screeningTime(first) - screeningTime(second));
  }

  function reset() {
    setQuery('');
    setStatus('ALL');
    setSort('recent');
  }

  return <>
    <div className="booking-history-filters">
      <label>Find a booking
        <input type="search" value={query} onChange={event => setQuery(event.target.value)}
          placeholder="Movie, room, seat or reference" />
      </label>
      <label>Status
        <select value={status} onChange={event => setStatus(event.target.value)}>
          {statuses.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label>Sort by
        <select value={sort} onChange={event => setSort(event.target.value)}>
          <option value="recent">Recently booked</option><option value="screening">Upcoming screening</option>
        </select>
      </label>
    </div>
    <p className="booking-history-count muted small" role="status">{matching.length} of {bookings.length} bookings</p>
    {matching.length ? <div className="booking-list booking-history-list">{matching.map(booking => {
      const confirmed = booking.status === 'CONFIRMED';
      const canAddToCalendar = booking.start_time && cinemaDate(booking.start_time).getTime() > now;
      return <BookingCard key={booking.id} booking={booking} now={now} onCancel={onCancel} onResume={onResume} busy={busy}
        actions={confirmed && <>
          <AdmissionPass booking={booking} token={token} />
          {canAddToCalendar && <button className="text-button" type="button" onClick={() => downloadBookingCalendar(booking)}>
            <CalendarPlus size={15} /> Add to calendar
          </button>}
        </>} />;
    })}</div> : <div className="empty-state">
      <p>No bookings match these filters.</p>
      <button className="text-button" type="button" onClick={reset}>Clear filters</button>
    </div>}
  </>;
}
