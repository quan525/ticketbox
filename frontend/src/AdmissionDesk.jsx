import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, RefreshCw } from 'lucide-react';
import { request } from './api.js';
import { bookedAtLabel } from './model.js';
import './admission.css';

const CHECK_INS = '/admin/admissions/check-ins';
const venueDate = date => bookedAtLabel(date, { venue: true });

function checkInMessage(result) {
  if (result.status === 'CHECKED_IN') return `Admitted ${result.entry.seat_count} seat${result.entry.seat_count === 1 ? '' : 's'} for ${result.entry.movie_title}.`;
  if (result.status === 'ALREADY_CHECKED_IN') return `This booking was already checked in at ${venueDate(result.entry.checked_in_at)}.`;
  if (result.status === 'TOO_EARLY') return `Entry opens ${venueDate(result.opens_at)} (Vietnam time).`;
  if (result.status === 'SCREENING_ENDED') return 'This screening has ended.';
  return 'The admission could not be confirmed.';
}

export default function AdmissionDesk({ token, canCheckIn }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [history, setHistory] = useState({ loading: true });
  const [refresh, setRefresh] = useState(0);
  const pendingCheckIn = useRef(null);
  const codeInput = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    setHistory({ loading: true });
    request(CHECK_INS, { token, signal: controller.signal }).then(rows => {
      if (!controller.signal.aborted) setHistory({ rows });
    }).catch(error => {
      if (!controller.signal.aborted) setHistory({ error: error.message });
    });
    return () => controller.abort();
  }, [token, refresh]);

  useEffect(() => () => pendingCheckIn.current?.abort(), []);

  useEffect(() => {
    if (feedback && !busy) codeInput.current?.focus();
  }, [feedback, busy]);

  async function checkIn(event) {
    event.preventDefault();
    const submitted = code.trim();
    if (!canCheckIn || !submitted || pendingCheckIn.current) return;
    const controller = new AbortController();
    pendingCheckIn.current = controller;
    setBusy(true);
    setFeedback(null);

    try {
      const result = await request(CHECK_INS, {
        method: 'POST', token, signal: controller.signal, body: { code: submitted },
      });
      if (controller.signal.aborted) return;
      setFeedback({ success: result.status === 'CHECKED_IN', text: checkInMessage(result) });
      if (result.entry) {
        setCode('');
        setRefresh(value => value + 1);
      }
    } catch (error) {
      if (!controller.signal.aborted) setFeedback({ success: false, text: error.message });
    } finally {
      pendingCheckIn.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return <div className="admission-desk">
    {canCheckIn && <section className="admin-panel admission-check-in">
      <h2>Check in a booking</h2>
      <form className="admission-check-in-form" onSubmit={checkIn}>
        <label>Admission pass code
          <input ref={codeInput} value={code} onChange={event => setCode(event.target.value)} placeholder="Enter or paste the code"
            autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={64} required disabled={busy} />
        </label>
        <button type="submit" className="primary-button" disabled={busy || !code.trim()}>
          <CheckCircle2 size={17} /> {busy ? 'Checking pass…' : 'Check in'}
        </button>
      </form>
      {feedback && <p className={feedback.success ? 'admission-success' : 'inline-error'} role="status">{feedback.text}</p>}
    </section>}
    <section className="admin-panel admission-history">
      <div className="admin-panel-heading">
        <h2>Recent check-ins</h2>
        <button type="button" className="admin-text-action" disabled={history.loading} onClick={() => setRefresh(value => value + 1)}>
          <RefreshCw size={16} /> Refresh
        </button>
      </div>
      {history.loading && <p role="status">Loading check-ins…</p>}
      {history.error && <p className="inline-error" role="alert">{history.error}</p>}
      {history.rows?.length === 0 && <p className="muted small">No bookings have checked in yet.</p>}
      {!!history.rows?.length && <div className="admin-table-scroll"><table className="admin-table">
        <thead><tr><th scope="col">Booking</th><th scope="col">Screening</th><th scope="col">Seats admitted</th>
          <th scope="col">Checked in (Vietnam time)</th><th scope="col">Staff</th></tr></thead>
        <tbody>{history.rows.map(row => <tr key={row.booking_id}>
          <td>#{row.booking_id}</td><td><strong>{row.movie_title}</strong><small>{row.room_name}</small></td>
          <td>{row.seat_count}</td><td>{venueDate(row.checked_in_at)}</td><td>{row.checked_in_by}</td>
        </tr>)}</tbody>
      </table></div>}
    </section>
  </div>;
}
