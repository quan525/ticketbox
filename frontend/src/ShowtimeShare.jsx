import { useState } from 'react';
import { Link2 } from 'lucide-react';
import { showtimeLink } from './showtimeLink.js';

export default function ShowtimeShare({ showId }) {
  const [feedback, setFeedback] = useState('');
  const [manualLink, setManualLink] = useState('');

  async function copyLink() {
    const link = showtimeLink(showId);
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(link);
        setManualLink('');
        setFeedback('Showtime link copied.');
        return;
      }
    } catch { /* Offer a selectable link when browser clipboard access is unavailable. */ }
    setFeedback('Select and copy the showtime link below.');
    setManualLink(link);
  }

  return <div className="showtime-share">
    <button type="button" className="secondary-button" onClick={copyLink}><Link2 size={15} />Copy showtime link</button>
    {feedback && <p className="muted small" role="status">{feedback}</p>}
    {manualLink && <input aria-label="Showtime link" readOnly value={manualLink} onFocus={event => event.target.select()} />}
  </div>;
}
