import { useCallback, useEffect, useRef, useState } from 'react';
import { QrCode } from 'lucide-react';
import QRCode from 'qrcode';
import { request } from './api.js';
import { Dialog } from './components.jsx';
import { bookedAtLabel, cinemaDate } from './model.js';
import './admission.css';

export default function AdmissionPass({ booking, token }) {
  const [panel, setPanel] = useState(null);
  const attempt = useRef(null);
  useEffect(() => () => attempt.current?.abort(), []);

  const close = useCallback(() => {
    attempt.current?.abort();
    attempt.current = null;
    setPanel(null);
  }, []);

  async function open() {
    attempt.current?.abort();
    const controller = new AbortController();
    attempt.current = controller;
    setPanel({ loading: true });

    try {
      const pass = await request(`/bookings/${booking.id}/admission-pass`, {
        method: 'POST', token, signal: controller.signal,
      });
      let image = '';
      if (pass.code && !controller.signal.aborted) {
        try {
          image = await QRCode.toDataURL(pass.code, { width: 240, margin: 4, errorCorrectionLevel: 'M' });
        } catch { /* The human-readable pass code is still usable. */ }
      }
      if (!controller.signal.aborted) setPanel({ pass, image });
    } catch (error) {
      if (!controller.signal.aborted) setPanel({ error: error.message });
    }
  }

  const hasEnded = booking.end_time && cinemaDate(booking.end_time).getTime() <= Date.now();
  return <>
    {booking.status === 'CONFIRMED' && !hasEnded && <button className="text-button" type="button" onClick={open}>
      <QrCode size={15} /> Admission pass
    </button>}
    {panel && <Dialog title="Admission pass" onClose={close}>
      <div className="admission-pass-content">
        {panel.loading && <p className="muted" role="status">Generating your admission pass…</p>}
        {panel.error && <>
          <p className="inline-error" role="alert">{panel.error}</p>
          <button type="button" className="secondary-button" onClick={open}>Retry</button>
        </>}
        {panel.pass && <>
          <h2>{panel.pass.movie_title}</h2>
          <p>{panel.pass.room_name} · Seats {panel.pass.seats.join(', ')}</p>
          {panel.pass.checked_in_at ? <p role="status">Checked in at {bookedAtLabel(panel.pass.checked_in_at)}.</p> : <>
            {panel.image && <img className="admission-qr" src={panel.image} width="240" height="240" alt="Scan this QR code at the cinema entrance" />}
            <p className="muted small">Show this pass at the entrance. It admits the whole booking once.</p>
            <code className="admission-pass-code" aria-label="Admission code">{panel.pass.code}</code>
            <p className="muted small">Entry opens {bookedAtLabel(panel.pass.opens_at)}.</p>
          </>}
        </>}
      </div>
    </Dialog>}
  </>;
}
