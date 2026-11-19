import { cinemaDate } from './model.js';

const encoder = new TextEncoder();

function calendarText(value) {
  return String(value ?? '').replaceAll('\\', '\\\\').replace(/\r\n?|\n/g, '\\n')
    .replace(/[;,]/g, '\\$&').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

function calendarTime(date) {
  return date.toISOString().replace(/[:-]|\.\d{3}/g, '');
}

function foldLine(line) {
  let folded = '';
  let width = 0;
  for (const character of line) {
    const bytes = encoder.encode(character).length;
    if (width + bytes > 75) {
      folded += '\r\n ';
      width = 1;
    }
    folded += character;
    width += bytes;
  }
  return folded;
}

export function downloadBookingCalendar(booking) {
  if (booking.status !== 'CONFIRMED' || !booking.start_time) return;
  const start = cinemaDate(booking.start_time);
  if (!Number.isFinite(start.getTime())) return;
  const end = booking.end_time ? cinemaDate(booking.end_time) : null;
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ticket Box//Cinema Bookings//EN',
    'BEGIN:VEVENT', `UID:${calendarText(`booking-${booking.id}@${window.location.host}`)}`,
    `DTSTAMP:${calendarTime(new Date())}`, `DTSTART:${calendarTime(start)}`,
  ];
  if (end && end > start) lines.push(`DTEND:${calendarTime(end)}`);
  lines.push(`SUMMARY:${calendarText(booking.movie_title)}`, `LOCATION:${calendarText(booking.room_name)}`,
    `DESCRIPTION:${calendarText(`Ticket Box booking #${booking.id}\nSeats: ${(booking.seats || []).join(', ')}`)}`,
    'END:VEVENT', 'END:VCALENDAR', '');

  const file = new Blob([lines.map(foldLine).join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = `ticketbox-booking-${booking.id}.ics`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
