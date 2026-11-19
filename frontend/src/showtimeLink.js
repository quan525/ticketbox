import { ApiError, request } from './api.js';
import { upcomingShows } from './model.js';

export function linkedShowtimeId(hash = window.location.hash) {
  if (hash !== '#showtime' && !hash.startsWith('#showtime=')) return undefined;
  const match = /^#showtime=([1-9]\d{0,9})$/.exec(hash);
  const id = match ? Number(match[1]) : null;
  return id !== null && id <= 2147483647 ? id : null;
}

export function showtimeLink(showId) {
  const link = new URL(window.location.pathname, window.location.origin);
  link.hash = `showtime=${showId}`;
  return link.href;
}

export async function loadUpcomingShowtime(showId, signal) {
  const show = await request(`/shows/${showId}`, { signal });
  if (!show?.movie || show.movie.archived || !show.room || upcomingShows([show]).length === 0) {
    throw new ApiError('This screening is no longer available. Choose another showtime.', 404);
  }
  return show;
}
