import { Printer } from 'lucide-react';
import { calendarDayLabel, money, venueDateKey, venueTime } from './model.js';
import { screeningSales, screeningsForDay, screeningStatus } from './operationsReports.js';
import './operationsReports.css';

function DayControl({ date, onDateChange, action }) {
  return <div className="operations-controls">
    <label>Cinema date
      <input type="date" value={date} onChange={event => onDateChange(event.target.value)} />
    </label>
    {action}
  </div>;
}

export function ScreeningInsights({ data, date, onDateChange, query, canViewSales }) {
  const shows = screeningsForDay(data, date, query);
  const sales = canViewSales ? screeningSales(data) : null;
  const totals = shows.reduce((count, show) => ({
    seats: count.seats + show.capacity.total,
    booked: count.booked + show.capacity.booked,
    held: count.held + show.capacity.held,
    available: count.available + show.capacity.available,
  }), { seats: 0, booked: 0, held: 0, available: 0 });
  const paid = sales && shows.reduce((sum, show) => sum + (sales.get(show.id) ?? 0), 0);
  const percent = totals.seats ? `${Math.round(totals.booked / totals.seats * 100)}%` : '—';

  return <section className="operations-report">
    <DayControl date={date} onDateChange={onDateChange} />
    {shows.length === 0 ? <p className="operations-empty">No screenings match this date and search.</p> : <>
      <dl className="operations-metrics">
        <div><dt>Booked occupancy</dt><dd>{percent}</dd><small>{totals.booked} of {totals.seats} seats booked</small></div>
        <div><dt>Seats held</dt><dd>{totals.held}</dd><small>Awaiting payment</small></div>
        <div><dt>Seats available</dt><dd>{totals.available}</dd><small>Across {shows.length} screenings</small></div>
        {sales && <div><dt>Verified sales</dt><dd>{money(paid)}</dd><small>For these screenings, excluding demo payments</small></div>}
      </dl>
      <div className="admin-panel admin-table-scroll">
        <table className="admin-table operations-table">
          <caption>Screening performance · Vietnam time</caption>
          <thead><tr><th scope="col">Screening</th><th scope="col">Room</th><th scope="col">Occupancy</th><th scope="col">Available</th><th scope="col">Seat inventory</th>{sales && <th scope="col">Verified sales</th>}</tr></thead>
          <tbody>{shows.map(show => <tr key={show.id}>
            <td><strong>{show.movie.title}</strong><small>{venueTime(show.start_time)}</small></td>
            <td>{show.room.name}</td>
            <td>
              {show.capacity.total > 0 && <meter
                min="0" max={show.capacity.total} value={show.capacity.booked} aria-label={`Booked seats for ${show.movie.title}`}
              />}
              <small>{show.capacity.booked} / {show.capacity.total} booked · {show.capacity.held} held</small>
            </td>
            <td>{show.capacity.available}</td>
            <td>{screeningStatus(show.capacity)}</td>
            {sales && <td>{money(sales.get(show.id) ?? 0)}</td>}
          </tr>)}</tbody>
        </table>
      </div>
    </>}
  </section>;
}

export function VenueRunSheet({ data, date, onDateChange, query }) {
  const shows = screeningsForDay(data, date, query, { includeOvernight: true });
  const rooms = new Map();
  for (const show of shows) {
    const room = rooms.get(show.room.id);
    if (room) room.shows.push(show);
    else rooms.set(show.room.id, { ...show.room, shows: [show] });
  }
  const roomGroups = [...rooms.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const printAction = <button className="secondary-button" disabled={!shows.length} onClick={() => window.print()}>
    <Printer size={16} /> Print run sheet
  </button>;

  return <section className="operations-report venue-run-sheet" aria-label="Venue run sheet">
    <DayControl date={date} onDateChange={onDateChange} action={printAction} />
    {date && <header className="operations-run-header">
      <p className="operations-print-title">Ticket Box venue run sheet</p>
      <h2>{calendarDayLabel(date)}</h2>
      <p>{date} · Vietnam time · {shows.length} {shows.length === 1 ? 'screening' : 'screenings'}
        {query.trim() && <> · Filtered by “{query.trim()}”</>}
      </p>
    </header>}
    {roomGroups.length === 0 && <p className="operations-empty">No screenings match this date and search.</p>}
    {roomGroups.map(room => <section key={room.id} className="operations-room admin-panel admin-table-scroll">
      <table className="admin-table operations-table">
        <caption>{room.name}</caption>
        <thead><tr><th scope="col">Starts</th><th scope="col">Ends</th><th scope="col">Movie</th><th scope="col">Booked</th><th scope="col">Held</th><th scope="col">Available</th></tr></thead>
        <tbody>{room.shows.map(show => <tr key={show.id}>
          <td>
            {venueTime(show.start_time)}
            {venueDateKey(show.start_time) !== date && <small>{venueDateKey(show.start_time)}</small>}
          </td>
          <td>
            {show.end_time ? venueTime(show.end_time) : '—'}
            {show.end_time && venueDateKey(show.end_time) !== date && <small>{venueDateKey(show.end_time)}</small>}
          </td>
          <td><strong>{show.movie.title}</strong><small>Screening #{show.id}</small></td>
          <td>{show.capacity.booked} / {show.capacity.total}</td>
          <td>{show.capacity.held}</td>
          <td>{show.capacity.total ? show.capacity.available : 'No seats'}</td>
        </tr>)}</tbody>
      </table>
    </section>)}
  </section>;
}
