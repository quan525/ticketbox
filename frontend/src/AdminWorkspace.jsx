import { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, Armchair, ArrowLeft, ArrowUpRight, CalendarDays, ChartColumn, CheckCircle2, CircleAlert, Download, Film, LayoutDashboard, ListOrdered, LogOut, Plus, RefreshCw, Search, ShieldCheck, Ticket, Users, Wallet, X } from 'lucide-react';
import { request } from './api.js';
import { Poster } from './components.jsx';
import { bookedAtLabel, venueDateKey, venueDayLabel, money, venueTime } from './model.js';
import { adminMetrics, bookingState, canReviewPayment, isDemoPayment, isOperator, hasPermission, labelStatus, matchesSearch } from './adminModel.js';
import AdminEditor, { RoomSeatPreview } from './AdminForms.jsx';
import './admin.css';
import SepayEvents from './SepayEvents.jsx';
import AdmissionDesk from './AdmissionDesk.jsx';
import { ScreeningInsights, VenueRunSheet } from './OperationsReports.jsx';
import { downloadBookingsCsv, downloadPaymentsCsv } from './operationsReports.js';

const sections = [
  ['overview', 'Overview', LayoutDashboard], ['movies', 'Movies', Film], ['shows', 'Showtimes', CalendarDays],
  ['insights', 'Screening insights', ChartColumn], ['run-sheet', 'Venue run sheet', ListOrdered],
  ['rooms', 'Rooms & seats', Armchair], ['bookings', 'Bookings', Ticket], ['admissions', 'Admissions', CheckCircle2],
  ['payments', 'Payments', Wallet], ['customers', 'Customers', Users], ['employees', 'Employees', ShieldCheck],
];
const descriptions = {
  overview: 'A clear view of your cinema. A better start to every show.', movies: 'Manage the stories on your big screens.',
  shows: 'The right film. The right room. Right on time.', rooms: 'Every great movie night starts with a good seat.',
  insights: 'Track occupancy, holds, and verified sales by cinema date.',
  'run-sheet': 'Review or print the screening schedule grouped by room.',
  admissions: 'Validate admission passes and review completed check-ins.',
  bookings: 'Find a reservation and keep every movie night on track.', payments: 'Match transfers, review requests, and confirm reservations.', customers: 'Find customer profiles and their booking history.', employees: 'Manage your cinema team, roles and module permissions.',
};
function Status({ value }) { return <span className={`admin-status admin-status-${String(value).toLowerCase()}`}>{labelStatus(value)}</span>; }
function Table({ headings, children, empty }) { return <div className="admin-table-scroll"><table className="admin-table"><thead><tr>{headings.map(heading => <th key={heading}>{heading}</th>)}</tr></thead><tbody>{empty ? <tr><td colSpan={headings.length}><div className="admin-table-empty"><Search size={25} /><strong>No matching records</strong><span>Try another search or filter.</span></div></td></tr> : children}</tbody></table></div>; }

export default function AdminWorkspace({ session, onExit, onSignOut, onSignIn, onCatalogChanged }) {
  const [section, setSection] = useState('overview'); const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('ALL'); const [showDate, setShowDate] = useState('');
  const [operationsDate, setOperationsDate] = useState(() => venueDateKey(new Date()));
  const [data, setData] = useState(null); const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const [editor, setEditor] = useState(null); const [message, setMessage] = useState('');
  const [accessUser, setAccessUser] = useState(session?.user);
  useEffect(() => setAccessUser(session?.user), [session?.user]);
  const permitted = isOperator(accessUser);
  const can = permission => hasPermission(accessUser, permission);
  const visibleSections = sections.filter(([id]) => {
    if (id === 'overview') return true;
    if (id === 'employees') return accessUser?.role === 'ADMIN';
    if (id === 'insights' || id === 'run-sheet') return can('VIEW_SHOWS');
    if (id === 'admissions') return can('VIEW_BOOKINGS');
    return can(`VIEW_${id.toUpperCase()}`);
  });
  const canOpenSection = visibleSections.some(([id]) => id === section);
  useEffect(() => { if (!canOpenSection) setSection('overview'); }, [canOpenSection]);
  const load = useCallback(async signal => {
    if (!permitted) return;
    setLoading(true);
    try { const current = await request('/auth/me', { token: session.token, signal }); setAccessUser(current); if (!isOperator(current)) { setData(null); setEditor(null); return; } const next = await request('/admin/workspace', { token: session.token, signal }); if (!signal?.aborted) { setData(next); setError(''); } }
    catch (failure) { if (!signal?.aborted) setError(failure.status === 403 ? 'Your account no longer has access to this workspace.' : failure.message); }
    finally { if (!signal?.aborted) setLoading(false); }
  }, [session?.token, permitted]);
  useEffect(() => {
    if (!permitted) return;
    const controller = new AbortController(); load(controller.signal);
    const timer = setInterval(() => load(controller.signal), 30000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [load, permitted]);
  useEffect(() => { if (!message) return; const timer = setTimeout(() => setMessage(''), 5000); return () => clearTimeout(timer); }, [message]);
  const closeEditor = useCallback(() => setEditor(null), []);
  const edit = (kind, item = null) => setEditor({ kind, item });
  function navigate(next, nextFilter = 'ALL') { setSection(next); setFilter(nextFilter); setQuery(''); setShowDate(''); }
  async function save(kind, item, body) {
    const routes = {
      'create-user': ['/users', 'POST'],
      movie: [item ? `/movies/${item.id}` : '/movies', item ? 'PUT' : 'POST'], room: ['/admin/rooms', 'POST'], show: ['/admin/shows', 'POST'],
      payment: [`/payments/${item?.id}/complete`, 'PATCH'], 'cancel-payment': [`/payments/${item?.id}/cancel`, 'PATCH'],
      'cancel-booking': [`/bookings/${item?.id}/cancel`, 'PATCH'], archive: [`/admin/movies/${item?.id}/archive`, 'PATCH'], role: [`/admin/users/${item?.id}/role`, 'PATCH'], permissions: [`/admin/users/${item?.id}/permissions`, 'PATCH'],
    };
    const [path, method] = routes[kind];
    await request(path, { method, token: session.token, ...(body !== undefined ? { body } : {}) });
    if (kind === 'create-user') navigate('customers');
    await load();
    if (['movie', 'show', 'room', 'archive'].includes(kind)) onCatalogChanged?.();
    setMessage(({ 'create-user': `Customer account ${body?.username} created.`, movie: 'Movie saved.', room: 'Room and seats created.', show: 'Screening scheduled. Seats are ready to book.', payment: 'Verified payment confirmed. The seats are booked.', 'cancel-payment': 'Payment request rejected.', 'cancel-booking': 'Reservation cancelled and seats released.', archive: item?.archived ? 'Movie restored.' : 'Movie archived.', permissions: 'Account permissions updated. Changes apply to the next request.', role: 'Account role updated.' })[kind]);
  }
  const metrics = useMemo(() => data ? adminMetrics(data) : null, [data]);
  if (!permitted) return <div className="admin-access"><span className="admin-access-symbol"><ShieldCheck size={34} /></span><span className="admin-kicker">TICKETBOX / OPERATIONS</span><h1>{session ? 'Administrator access required.' : 'Your cinema, behind the scenes.'}</h1><p>{session ? 'Your account needs access to an operations module to open this workspace. Use the booking site with your current account.' : 'Sign in with an account that has permission to manage Ticketbox.'}</p><div><button className="secondary-button" onClick={onExit}><ArrowLeft size={15} />Booking site</button>{!session && <button className="primary-button" onClick={onSignIn}>Admin sign in <ArrowUpRight size={17} /></button>}</div></div>;

  const username = id => [...(data?.users || []), ...(data?.employees || [])].find(user => user.id === id)?.username || `User #${id}`;
  const customerBooking = payment => data?.bookings.find(booking => booking.id === payment.booking_id);
  const capacity = id => data?.availability.find(item => item.show_id === id) || { total: 0, available: 0, held: 0, booked: 0 };
  const now = Date.now();
  const nextShows = data?.shows.filter(show => show.end_time && new Date(show.end_time).getTime() > now).sort((a, b) => new Date(a.start_time) - new Date(b.start_time)) || [];
  const movieRows = data?.movies.filter(movie => matchesSearch(query, movie.title, movie.author, movie.language) && (filter === 'ALL' || (filter === 'ARCHIVED' ? movie.archived : !movie.archived))) || [];
  const showRows = data?.shows.filter(show => matchesSearch(query, show.movie.title, show.room.name) && (!showDate || venueDateKey(show.start_time) === showDate)).sort((a, b) => new Date(a.start_time || 0) - new Date(b.start_time || 0)) || [];
  const bookingRows = data?.bookings.filter(booking => matchesSearch(query, booking.id, booking.movie_title, username(booking.user_id), booking.seats.join(' ')) && (filter === 'ALL' || bookingState(booking) === filter)).sort((a, b) => b.id - a.id) || [];
  const paymentRows = data?.payments.filter(payment => {
    const booking = customerBooking(payment);
    return matchesSearch(query, payment.id, payment.booking_id, payment.transaction_id, booking?.movie_title, booking && username(booking.user_id)) &&
      (filter === 'ALL' || (filter === 'REVIEW' ? canReviewPayment(payment, data) : filter === 'DEMO' ? isDemoPayment(payment) : payment.status === filter));
  }).sort((a, b) => b.id - a.id) || [];
  const userRows = data?.users.filter(user => matchesSearch(query, user.username, user.first_name, user.last_name, user.email)) || [];
  const employeeRows = (data?.employees || []).filter(user => matchesSearch(query, user.username, user.first_name, user.last_name, user.email) && (filter === 'ALL' || user.role === filter));
  const roomRows = data?.rooms.filter(room => matchesSearch(query, room.name)) || [];
  const sectionCounts = {
    movies: movieRows.length, shows: showRows.length, rooms: roomRows.length, bookings: bookingRows.length,
    payments: paymentRows.length, customers: userRows.length, employees: employeeRows.length,
  };
  const searchTarget = { overview: 'movies and showtimes', insights: 'screenings', 'run-sheet': 'screenings' }[section] || section;

  const seatCount = data?.rooms.reduce((sum, room) => sum + room.seat_count, 0) || 0;

  function showTable(rows) {
    return <Table headings={['Movie', 'Screening', 'Room', 'Seats', 'Status']} empty={!rows.length}>{rows.map(show => {
      const count = capacity(show.id); const ended = show.end_time && new Date(show.end_time).getTime() < now;
      return <tr key={show.id}><td><strong>{show.movie.title}</strong><small>{show.movie.duration_min} min · {show.movie.language}</small></td><td><strong>{venueTime(show.start_time)}</strong><small>{venueDayLabel(show.start_time)}</small></td><td>{show.room.name}</td><td><div className="admin-occupancy"><span>{count.booked} / {count.total} booked</span><i><b style={{ width: `${count.total ? count.booked / count.total * 100 : 0}%` }} /></i></div>{count.held > 0 && <small>{count.held} held</small>}</td><td><span className={`admin-status ${ended ? 'admin-status-expired' : 'admin-status-confirmed'}`}>{ended ? 'Ended' : show.start_time && new Date(show.start_time).getTime() <= now ? 'In progress' : 'Scheduled'}</span>{!count.total && <small className="admin-warning-text">No seats generated</small>}</td></tr>;
    })}</Table>;
  }

  return <div className={section === 'run-sheet' && can('VIEW_SHOWS') ? 'admin-shell admin-print-run-sheet' : 'admin-shell'}>
    <aside className="admin-sidebar"><button className="admin-brand" onClick={() => navigate('overview')}><span><Ticket size={25} /></span>ticketbox<span className="admin-brand-dot">.</span></button><div className="admin-workspace-tag"><i />CINEMA OPERATIONS</div><span className="admin-nav-caption">YOUR WORKSPACE</span><nav aria-label="Admin navigation">{visibleSections.map(([id, label, Icon]) => <button key={id} className={section === id ? 'active' : ''} onClick={() => navigate(id)}><Icon size={18} />{label}{id === 'payments' && metrics?.pendingReview > 0 && <span className="admin-nav-badge">{metrics.pendingReview}</span>}</button>)}</nav><div className="admin-sidebar-note"><span>✳</span><strong>Good shows.<br />Great operations.</strong><p>Keep every movie night moving.</p></div><div className="admin-sidebar-bottom"><button onClick={onExit} aria-label="Open booking site"><ArrowUpRight size={17} /><span>Open booking site</span></button><div className="admin-operator"><span>{session.user.username.slice(0, 1).toUpperCase()}</span><div><strong>{session.user.username}</strong><small>{labelStatus(session.user.role)}</small></div><button aria-label="Sign out of admin" onClick={onSignOut}><LogOut size={17} /></button></div></div></aside>
    <div className="admin-main"><header className="admin-topbar"><div><span>Workspace</span><i>/</i><strong>{sections.find(item => item[0] === section)?.[1]}</strong></div><label className="admin-search"><Search size={17} /><input type="search" aria-label="Search admin records" placeholder={`Search ${searchTarget}…`} value={query} onChange={event => setQuery(event.target.value)} /></label><button className="admin-refresh" disabled={loading} onClick={() => load()} aria-label="Refresh workspace"><RefreshCw size={16} className={loading ? 'admin-spinning' : ''} /><span>Refresh</span></button></header>
      <main className="admin-content"><div className="admin-page-heading"><div><span className="admin-kicker">{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span><h1>{section === 'overview' ? 'Your cinema, at a glance' : sections.find(item => item[0] === section)?.[1]}<span>.</span></h1><p>{descriptions[section]}</p></div><div className="admin-heading-actions">
          {section === 'customers' && accessUser?.role === 'ADMIN' && <button className="primary-button" disabled={!data} onClick={() => edit('create-user')}><Plus size={16} />Create user</button>}
          {section === 'employees' && accessUser.role === 'ADMIN' && <button className="primary-button" disabled={!data?.users.length} onClick={() => edit('add-employee')}><Plus size={16} />Add employee</button>}{can('MANAGE_MOVIES') && ['overview', 'movies'].includes(section) && <button className={section === 'movies' ? 'primary-button' : 'secondary-button'} onClick={() => edit('movie')}><Plus size={16} />Add movie</button>}{can('MANAGE_SHOWS') && ['overview', 'shows'].includes(section) && <button className="primary-button" onClick={() => edit('show')} disabled={!data?.movies.some(movie => !movie.archived) || !data?.rooms.some(room => room.seat_count > 0)}><Plus size={16} />Schedule show</button>}{can('MANAGE_ROOMS') && section === 'rooms' && <button className="primary-button" onClick={() => edit('room')}><Plus size={16} />Create room</button>}</div></div>
      {error && <div className="admin-error" role="alert"><CircleAlert size={18} /><span>{error}</span><button onClick={() => load()}>Try again</button></div>}
      {!data ? <div className="admin-loading" role="status"><RefreshCw size={25} className="admin-spinning" /><span>{loading ? 'Opening your workspace…' : 'Workspace is unavailable. Try refreshing.'}</span></div> : <>
        {section === 'overview' && <><div className="admin-stat-grid">{[[CalendarDays, 'Today’s screenings', metrics.todayShows, `${data.movies.filter(movie => !movie.archived).length} active films in your catalog`], [Ticket, 'Active reservations', metrics.activeHolds, 'Seats currently held for payment'], [Wallet, 'Verified revenue', money(metrics.verifiedRevenue), `All time · excludes ${metrics.demoPayments} demo payments`], [ShieldCheck, 'Payments to review', metrics.pendingReview, 'Pending requests with valid reservations']].filter((_, index) => can(['VIEW_SHOWS', 'VIEW_BOOKINGS', 'VIEW_PAYMENTS', 'VIEW_PAYMENTS'][index])).map(([Icon, label, value, detail], index) => <div className={`admin-stat ${index === 3 ? 'admin-stat-highlight' : ''}`} key={label}><div><span>{label}</span><Icon size={18} /></div><strong>{value}</strong><small>{detail}</small></div>)}</div>
          <div className="admin-overview-grid">{can('VIEW_SHOWS') && <section className="admin-panel"><div className="admin-panel-heading"><div><span className="admin-kicker">THE RUNNING ORDER</span><h2>Upcoming screenings</h2></div><button className="admin-text-action" disabled={!can('VIEW_SHOWS')} onClick={() => navigate('shows')}>All showtimes <ArrowUpRight size={16} /></button></div>{showTable(nextShows.filter(show => matchesSearch(query, show.movie.title, show.room.name)).slice(0, 5))}</section>}<aside className="admin-attention"><span className="admin-kicker">A LITTLE ATTENTION</span><h2>Keep things moving.</h2><button hidden={!can('VIEW_PAYMENTS')} disabled={!can('VIEW_PAYMENTS')} onClick={() => navigate('payments', 'REVIEW')}><span className="admin-attention-icon"><Wallet size={21} /></span><span><strong>{metrics.pendingReview} payments to review</strong><small>Verify transfers before holds expire.</small></span><ArrowUpRight size={17} /></button><button hidden={!can('VIEW_BOOKINGS')} disabled={!can('VIEW_BOOKINGS')} onClick={() => navigate('bookings', 'PENDING')}><span className="admin-attention-icon"><Ticket size={21} /></span><span><strong>{metrics.activeHolds} active reservations</strong><small>Check seats, customers, and expiry.</small></span><ArrowUpRight size={17} /></button><div className="admin-attention-foot"><ShieldCheck size={17} /><p>Demo payments are labeled and excluded from verified revenue.</p></div></aside></div>
          {can('VIEW_BOOKINGS') && <section className="admin-panel admin-recent"><div className="admin-panel-heading"><div><span className="admin-kicker">RECENT ACTIVITY</span><h2>Latest reservations</h2></div><button className="admin-text-action" disabled={!can('VIEW_BOOKINGS')} onClick={() => navigate('bookings')}>All bookings <ArrowUpRight size={16} /></button></div><Table headings={['Booking', 'Customer', 'Movie', 'Booked at (Vietnam time)', 'Total', 'Status']} empty={!data.bookings.length}>{[...data.bookings].sort((a, b) => b.id - a.id).slice(0, 5).map(booking => <tr key={booking.id}><td><button className="admin-text-action" onClick={() => edit('booking', booking)}>#{String(booking.id).padStart(5, '0')}</button></td><td>{username(booking.user_id)}</td><td><strong>{booking.movie_title}</strong><small>{venueDayLabel(booking.start_time)} · {venueTime(booking.start_time)}</small></td><td>{bookedAtLabel(booking.created_at, { venue: true })}</td><td>{money(booking.total_price)}</td><td><Status value={bookingState(booking)} /></td></tr>)}</Table></section>}
        </>}
        {Object.hasOwn(sectionCounts, section) && <div className="admin-list-toolbar">
          <span>{sectionCounts[section]} {['customers', 'employees'].includes(section) ? 'accounts' : section === 'shows' ? 'screenings' : section}</span>
          {['movies', 'bookings', 'payments', 'employees'].includes(section) && <label>Filter
            <select aria-label={`Filter ${section}`} value={filter} onChange={event => setFilter(event.target.value)}>
              {({
                movies: [['ALL', 'All movies'], ['ACTIVE', 'Active'], ['ARCHIVED', 'Archived']],
                bookings: [['ALL', 'All statuses'], ['PENDING', 'Pending'], ['CONFIRMED', 'Confirmed'], ['CANCELLED', 'Cancelled'], ['EXPIRED', 'Expired']],
                payments: [['ALL', 'All payments'], ['REVIEW', 'Needs review'], ['PENDING', 'Pending'], ['PAID', 'Paid'], ['CANCELLED', 'Cancelled'], ['DEMO', 'Demo payments']],
                employees: [['ALL', 'All roles'], ['ADMIN', 'Admins'], ['MODERATOR', 'Employees'], ['USER', 'Custom access']],
              })[section].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>}
          {section === 'shows' && can('VIEW_SHOWS') && <label>Screening date
            <input type="date" aria-label="Filter screening date" value={showDate} onChange={event => setShowDate(event.target.value)} />
            <button className="admin-text-action" onClick={() => setShowDate('')}>Clear</button>
          </label>}
          {section === 'bookings' && can('VIEW_BOOKINGS') && <button className="secondary-button operations-export"
            disabled={!bookingRows.length} onClick={() => downloadBookingsCsv(bookingRows)}><Download size={15} /> Export filtered CSV</button>}
          {section === 'payments' && can('VIEW_PAYMENTS') && <button className="secondary-button operations-export"
            disabled={!paymentRows.length} onClick={() => downloadPaymentsCsv(paymentRows)}><Download size={15} /> Export filtered CSV</button>}
        </div>}
        {section === 'insights' && can('VIEW_SHOWS') && <ScreeningInsights data={data} date={operationsDate}
          onDateChange={setOperationsDate} query={query} canViewSales={can('VIEW_BOOKINGS') && can('VIEW_PAYMENTS')} />}
        {section === 'run-sheet' && can('VIEW_SHOWS') && <VenueRunSheet data={data} date={operationsDate}
          onDateChange={setOperationsDate} query={query} />}
        {section === 'admissions' && can('VIEW_BOOKINGS') && <AdmissionDesk token={session.token} canCheckIn={can('MANAGE_BOOKINGS')} />}
        {section === 'movies' && can('VIEW_MOVIES') && <section className="admin-panel"><Table headings={['Movie', 'Director', 'Runtime', 'Screenings', 'Visibility', 'Actions']} empty={!movieRows.length}>{movieRows.map(movie => <tr key={movie.id}><td><div className="admin-movie-cell"><div><Poster movie={movie} /></div><span><strong>{movie.title}</strong><small>{movie.language} · #{movie.id}</small></span></div></td><td>{movie.author}</td><td>{movie.duration_min} min</td><td>{data.shows.filter(show => show.movie.id === movie.id).length}</td><td><span className={`admin-status ${movie.archived ? 'admin-status-expired' : 'admin-status-confirmed'}`}>{movie.archived ? 'Archived' : 'Active'}</span></td><td><div className="admin-row-actions"><button className="admin-text-action" disabled={!can('MANAGE_MOVIES')} onClick={() => edit('movie', movie)} aria-label={`Edit ${movie.title}`}>Edit</button><button className="admin-icon-action" disabled={!can('MANAGE_MOVIES')} onClick={() => edit('archive', movie)} aria-label={`${movie.archived ? 'Restore' : 'Archive'} ${movie.title}`}><Archive size={16} /></button></div></td></tr>)}</Table></section>}
        {section === 'shows' && can('VIEW_SHOWS') && <><div className="admin-date-strip"><button className={!showDate ? 'active' : ''} onClick={() => setShowDate('')}>All dates<small>{data.shows.length} screenings</small></button>{Array.from({ length: 7 }, (_, index) => { const date = new Date(); date.setDate(date.getDate() + index); const key = venueDateKey(date); return <button key={key} className={showDate === key ? 'active' : ''} onClick={() => setShowDate(key)}>{index === 0 ? 'Today' : date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' })}<small>{data.shows.filter(show => venueDateKey(show.start_time) === key).length} screenings</small></button>; })}</div><section className="admin-panel">{showTable(showRows)}</section></>}
        {section === 'rooms' && can('VIEW_ROOMS') && <><p className="admin-form-hint admin-room-summary">{data.rooms.length} rooms · {seatCount} physical seats across the cinema</p><div className="admin-room-grid">{roomRows.map(room => <article className="admin-room-card" key={room.id}><div className="admin-room-card-top"><span><Armchair size={25} /></span><span className="admin-status admin-status-confirmed">{room.seat_count ? 'Ready' : 'No seats'}</span></div><span className="admin-kicker">ROOM {String(room.id).padStart(2, '0')}</span><h2>{room.name}</h2><div className="admin-room-card-stats"><span><strong>{room.seat_count}</strong>seats</span><span><strong>{room.seat_rows}</strong>rows</span><span><strong>{data.shows.filter(show => show.room.id === room.id).length}</strong>screenings</span></div><button className="secondary-button" onClick={() => edit('seats', room)}>{can('MANAGE_ROOMS') ? 'Manage seats' : 'View seat layout'} <ArrowUpRight size={16} /></button></article>)}</div></>}
        {section === 'bookings' && can('VIEW_BOOKINGS') && <section className="admin-panel"><Table headings={['Booking / Customer', 'Movie / Screening', 'Booked at (Vietnam time)', 'Seats', 'Total', 'Status', 'Actions']} empty={!bookingRows.length}>{bookingRows.map(booking => <tr key={booking.id}><td><strong>#{String(booking.id).padStart(5, '0')}</strong><small>{username(booking.user_id)}</small></td><td><strong>{booking.movie_title}</strong><small>{venueDayLabel(booking.start_time)} · {venueTime(booking.start_time)} · {booking.room_name}</small></td><td>{bookedAtLabel(booking.created_at, { venue: true })}</td><td>{booking.seats.join(', ')}</td><td>{money(booking.total_price)}</td><td><Status value={bookingState(booking)} /></td><td><div className="admin-row-actions"><button className="admin-text-action" onClick={() => edit('booking', booking)}>Details</button>{can('MANAGE_BOOKINGS') && bookingState(booking) === 'PENDING' && <button className="admin-icon-action" aria-label={`Cancel booking ${booking.id}`} onClick={() => edit('cancel-booking', booking)}><X size={16} /></button>}</div></td></tr>)}</Table></section>}
        {section === 'payments' && can('VIEW_PAYMENTS') && <section className="admin-panel"><Table headings={['Payment', 'Booking / Customer', 'Amount', 'Status', 'Transaction reference', 'Actions']} empty={!paymentRows.length}>{paymentRows.map(payment => { const booking = customerBooking(payment); const review = canReviewPayment(payment, data); return <tr key={payment.id}><td><strong>#{payment.id}</strong><small>{payment.method.replaceAll('_', ' ').toLowerCase()}</small></td><td><strong>Booking #{payment.booking_id}</strong><small>{booking ? username(booking.user_id) : 'Unknown customer'}</small></td><td><strong>{money(payment.amount)}</strong>{isDemoPayment(payment) && <span className="admin-demo-badge">Demo payment</span>}</td><td><Status value={payment.status} />{payment.status === 'PENDING' && !review && <small>Reservation {booking ? bookingState(booking).toLowerCase() : 'unavailable'}</small>}</td><td className="admin-reference">{payment.transaction_id || 'Not yet supplied'}</td><td>{review && can('MANAGE_PAYMENTS') ? <div className="admin-row-actions"><button className="admin-review-button" onClick={() => edit('payment', payment)}>Review <ArrowUpRight size={14} /></button><button className="admin-icon-action" aria-label={`Reject payment ${payment.id}`} onClick={() => edit('cancel-payment', payment)}><X size={16} /></button></div> : <span className="admin-muted">{payment.status === 'PAID' ? 'Completed' : 'No action'}</span>}</td></tr>; })}</Table></section>}
        {section === 'payments' && can('VIEW_PAYMENTS') && <SepayEvents token={session.token} />}
        {section === 'customers' && can('VIEW_CUSTOMERS') && <section className="admin-panel"><Table headings={['Customer', 'Email', 'Bookings', 'Actions']} empty={!userRows.length}>{userRows.map(user => <tr key={user.id}><td><div className="admin-person"><span>{user.username.slice(0, 1).toUpperCase()}</span><div><strong>{user.username}</strong><small>{[user.first_name, user.last_name].filter(Boolean).join(' ') || `Customer #${user.id}`}</small></div></div></td><td>{user.email || 'Not provided'}</td><td>{can('VIEW_BOOKINGS') ? data.bookings.filter(booking => booking.user_id === user.id).length : 'Restricted'}</td><td><button className="admin-text-action" onClick={() => edit('customer', user)}>Details & history</button></td></tr>)}</Table></section>}
        {section === 'employees' && accessUser.role === 'ADMIN' && <><p className="admin-form-hint">Employees have staff roles or custom module access. Add an existing customer account to your team here. Returning an employee to Customer resets their staff permissions.</p><section className="admin-panel"><Table headings={['Employee', 'Email', 'Role', 'Access', 'Actions']} empty={!employeeRows.length}>{employeeRows.map(user => <tr key={user.id}><td><div className="admin-person"><span>{user.username.slice(0, 1).toUpperCase()}</span><div><strong>{user.username}{user.id === session.user.id && <small className="admin-you">You</small>}</strong><small>{[user.first_name, user.last_name].filter(Boolean).join(' ') || `Employee #${user.id}`}</small></div></div></td><td>{user.email || 'Not provided'}</td><td><Status value={user.role} /></td><td>{user.role === 'ADMIN' ? 'Full administrator access' : user.custom_permissions ? `${user.permissions?.length || 0} module permissions` : 'Role defaults'}</td><td><div className="admin-row-actions">{user.role !== 'ADMIN' && <button className="admin-text-action" aria-label={`Manage permissions for ${user.username}`} onClick={() => edit('permissions', user)}>Permissions</button>}{user.id !== session.user.id && <button className="admin-text-action" aria-label={`Change role for ${user.username}`} onClick={() => edit('role', user)}>Change role</button>}</div></td></tr>)}</Table></section></>}

      </>}
      <footer className="admin-footer"><span><i />Connected to Ticketbox · updates every 30 seconds</span><span>{data?.refreshed_at ? `Updated ${venueTime(data.refreshed_at)}` : 'Waiting for data'}</span></footer></main>
    </div>
    {editor && data && (editor.kind === 'seats' ? <RoomSeatPreview key={editor.item.id} room={editor.item} token={session.token} onClose={closeEditor} canManage={can('MANAGE_ROOMS')} onChanged={() => load()} /> : <AdminEditor key={`${editor.kind}-${editor.item?.id || 'new'}`} editor={editor} data={data} session={{ ...session, user: accessUser }} onClose={closeEditor} onSave={save} />)}
    {message && <div className="toast" role="status"><CheckCircle2 size={17} />{message}<button className="icon-button" onClick={() => setMessage('')} aria-label="Dismiss notification"><X size={15} /></button></div>}
  </div>;
}
