import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Search, Sparkles } from 'lucide-react';
import { request } from './api.js';
import { dateKey, dayLabel, money, time, viewerZone } from './model.js';
import { loadUpcomingShowtime } from './showtimeLink.js';
import ShowtimeShare from './ShowtimeShare.jsx';
import './discovery.css';

const initialFilters = {
  movie_title: '', date: '', earliest_time: '', time_comparison: 'GTE',
  seat_count: 2, max_total_vnd: '', budget_comparison: 'LTE',
};

function screeningTime(choice) {
  return `${dayLabel(choice.starts_at)} · ${time(choice.starts_at)}`;
}

function seatGroup(choice) {
  return choice.seats.map(seat => seat.label).join(', ');
}

function ChooseSeats({ choice, opening, onChoose }) {
  return <button type="button" className="secondary-button" onClick={() => onChoose(choice)} disabled={opening !== null}>
    {opening === choice.show_id ? 'Opening…' : 'Choose seats'} <ArrowRight size={15} />
  </button>;
}

function ShowtimeComparison({ choices, opening, onChoose, onClear }) {
  return <section className="discovery-comparison" aria-labelledby="showtime-comparison-title">
    <header>
      <div>
        <h4 id="showtime-comparison-title">Compare showtimes</h4>
        <p className="muted small">Times in {viewerZone}. Seats and prices reflect the last search.</p>
      </div>
      <button type="button" className="secondary-button" onClick={onClear}>Clear comparison</button>
    </header>
    <div className="discovery-comparison-scroll" role="region" aria-label="Showtime comparison table" tabIndex={0}>
      <table>
        <thead><tr><th scope="col">Screening</th>{choices.map(choice => <th key={choice.show_id} scope="col">{choice.movie_title}</th>)}</tr></thead>
        <tbody>
          <tr><th scope="row">Starts</th>{choices.map(choice => <td key={choice.show_id}>{screeningTime(choice)}</td>)}</tr>
          <tr><th scope="row">Room</th>{choices.map(choice => <td key={choice.show_id}>{choice.room_name}</td>)}</tr>
          <tr><th scope="row">Seat group</th>{choices.map(choice => <td key={choice.show_id}>{seatGroup(choice)}</td>)}</tr>
          <tr><th scope="row">Total</th>{choices.map(choice => <td key={choice.show_id}><strong>{money(choice.total_vnd)}</strong></td>)}</tr>
          <tr><th scope="row">Reserve</th>{choices.map(choice => <td key={choice.show_id}><ChooseSeats choice={choice} opening={opening} onChoose={onChoose} /></td>)}</tr>
        </tbody>
      </table>
    </div>
  </section>;
}

export default function ShowtimeDiscovery({ onChoose }) {
  const [assistantEnabled, setAssistantEnabled] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [filters, setFilters] = useState(initialFilters);
  const [choices, setChoices] = useState(null);
  const [comparedIds, setComparedIds] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [searching, setSearching] = useState(null);
  const [opening, setOpening] = useState(null);
  const searchRequest = useRef(null);
  const showRequest = useRef(null);

  useEffect(() => {
    const config = new AbortController();
    request('/discovery/assistant', { signal: config.signal })
      .then(result => { if (!config.signal.aborted) setAssistantEnabled(result?.enabled === true); })
      .catch(() => { /* Manual search also works without the assistant. */ });
    return () => {
      config.abort();
      searchRequest.current?.abort();
      showRequest.current?.abort();
    };
  }, []);

  function editFilter(event) {
    const { name, value } = event.target;
    setFilters(previous => ({ ...previous, [name]: value }));
    setNotice('');
  }

  async function search(mode, payload) {
    searchRequest.current?.abort();
    const controller = new AbortController();
    searchRequest.current = controller;
    setSearching(mode);
    setChoices(null);
    setComparedIds([]);
    setError('');
    setNotice('');
    try {
      const response = await request(`/discovery/${mode === 'assistant' ? 'assistant' : 'search'}`, {
        method: 'POST',
        signal: controller.signal,
        body: { time_zone: viewerZone, ...payload },
      });
      if (controller.signal.aborted) return;
      if (mode === 'manual') {
        setChoices(response.choices);
      } else if (response.status === 'MATCHES') {
        const interpreted = Object.fromEntries(Object.entries(response.filters).filter(([, value]) => value != null));
        setFilters({ ...initialFilters, ...interpreted });
        setChoices(response.search.choices);
        setNotice('Filters updated from your request. You can edit them below.');
      } else {
        setNotice(response.message || 'Try again or use the filters below.');
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message);
    } finally {
      if (!controller.signal.aborted) setSearching(null);
    }
  }

  function searchManually(event) {
    event.preventDefault();
    search('manual', {
      filters: {
        ...filters,
        movie_title: filters.movie_title.trim() || null,
        date: filters.date || null,
        earliest_time: filters.earliest_time || null,
        seat_count: Number(filters.seat_count),
        max_total_vnd: filters.max_total_vnd === '' ? null : Number(filters.max_total_vnd),
      },
    });
  }

  function ask(event) {
    event.preventDefault();
    if (prompt.trim()) search('assistant', { prompt: prompt.trim() });
  }

  async function openChoice(choice) {
    const controller = new AbortController();
    showRequest.current = controller;
    setOpening(choice.show_id);
    setError('');
    try {
      const show = await loadUpcomingShowtime(choice.show_id, controller.signal);
      if (!controller.signal.aborted) onChoose(show, choice.seats.map(seat => seat.show_seat_id));
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message);
    } finally {
      if (!controller.signal.aborted) setOpening(null);
    }
  }

  function toggleComparison(showId) {
    setComparedIds(previous => previous.includes(showId)
      ? previous.filter(id => id !== showId)
      : previous.length < 3 ? [...previous, showId] : previous);
  }

  const compared = (choices || []).filter(choice => comparedIds.includes(choice.show_id));

  return <section className="discovery-panel" aria-labelledby="discovery-title">
    <h3 id="discovery-title">Find seats together</h3>
    {assistantEnabled && <form className="discovery-assistant" onSubmit={ask}>
      <label>Ask the showtime assistant
        <input value={prompt} onChange={event => setPrompt(event.target.value)} required maxLength={300}
          placeholder="Tìm 2 ghế cạnh nhau tối mai, tổng dưới 250.000₫" />
      </label>
      <button className="primary-button" disabled={Boolean(searching) || opening !== null || !prompt.trim()}>
        <Sparkles size={16} />{searching === 'assistant' ? 'Checking your request…' : 'Ask assistant'}
      </button>
    </form>}
    {notice && <p className="muted small" role="status">{notice}</p>}
    <form className="discovery-filters" onSubmit={searchManually}>
      <label>Movie<input name="movie_title" placeholder="Any movie" maxLength={120} value={filters.movie_title} onChange={editFilter} /></label>
      <label>Date<input type="date" name="date" min={dateKey(new Date())} value={filters.date} onChange={editFilter} /></label>
      <label>Earliest time<input type="time" name="earliest_time" value={filters.earliest_time} onChange={editFilter} /></label>
      {filters.earliest_time && <label>Time comparison<select name="time_comparison" value={filters.time_comparison} onChange={editFilter}>
        <option value="GTE">At or after</option><option value="GT">After</option>
      </select></label>}
      <label>Seats<select name="seat_count" value={filters.seat_count} onChange={editFilter}>
        {[1, 2, 3, 4, 5, 6].map(count => <option key={count}>{count}</option>)}
      </select></label>
      <label>Total budget (₫)<input type="number" name="max_total_vnd" min="0" step="0.01" placeholder="Any budget" value={filters.max_total_vnd} onChange={editFilter} /></label>
      {filters.max_total_vnd !== '' && <label>Budget comparison<select name="budget_comparison" value={filters.budget_comparison} onChange={editFilter}>
        <option value="LTE">Up to</option><option value="LT">Under</option>
      </select></label>}
      <button className="primary-button" disabled={searching === 'manual' || opening !== null}>
        <Search size={16} />{searching === 'manual' ? 'Searching…' : 'Find showtimes'}
      </button>
    </form>
    {searching && <p className="muted small" role="status">{searching === 'assistant' ? 'Interpreting your request…' : 'Checking available seats…'}</p>}
    {error && <p className="inline-error" role="alert">{error}</p>}
    {choices?.length === 0 && <p className="muted small" role="status">No showtimes match. Try a different date, group size, or budget.</p>}
    {choices?.length > 0 && <>
      <ul className="discovery-results" aria-label="Matching showtimes">
        {choices.map(choice => <li key={choice.show_id} className="discovery-result">
          <h4>{choice.movie_title}</h4>
          <p className="muted small">{screeningTime(choice)} · {choice.room_name}</p>
          <p className="small">{seatGroup(choice)} · <strong>{money(choice.total_vnd)}</strong></p>
          <div className="discovery-result-actions">
            <ChooseSeats choice={choice} opening={opening} onChoose={openChoice} />
            {choices.length > 1 && <button type="button" className="secondary-button discovery-compare-toggle"
              aria-label={`Compare ${choice.movie_title}, ${screeningTime(choice)}, ${choice.room_name}`}
              aria-pressed={comparedIds.includes(choice.show_id)}
              disabled={comparedIds.length === 3 && !comparedIds.includes(choice.show_id)}
              onClick={() => toggleComparison(choice.show_id)}>
              {comparedIds.includes(choice.show_id) ? 'Added to compare' : 'Compare'}
            </button>}
          </div>
          <ShowtimeShare showId={choice.show_id} />
        </li>)}
      </ul>
      {compared.length === 1 && <p className="muted small" role="status">Select one or two more screenings to compare.</p>}
      {compared.length >= 2 && <ShowtimeComparison choices={compared} opening={opening} onChoose={openChoice} onClear={() => setComparedIds([])} />}
    </>}
  </section>;
}
