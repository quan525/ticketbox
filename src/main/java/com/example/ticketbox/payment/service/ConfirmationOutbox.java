package com.example.ticketbox.payment.service;

import com.example.ticketbox.entity.Booking;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.Locale;
import java.util.UUID;

@Component
public class ConfirmationOutbox {
    private enum Mode { OFF, SANDBOX, LIVE }

    private final JdbcTemplate jdbc;
    private final Mode mode;

    public ConfirmationOutbox(JdbcTemplate jdbc, @Value("${TICKETBOX_CONFIRMATIONS:off}") String mode) {
        this.jdbc = jdbc;
        this.mode = Mode.valueOf(mode.strip().toUpperCase(Locale.ROOT));
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void capture(Booking booking) {
        if (mode == Mode.OFF) return;
        var show = booking.getShow();
        var recipient = booking.getUser().getEmail();
        var id = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO notifications.confirmation_events
                    (id, booking_id, event_type, recipient, movie, room, show_time)
                VALUES (?, ?, 'booking.confirmed.v1', ?, ?, ?, ?)
                """, id, booking.getId(), recipient, show.getMovie().getTitle(),
                show.getRoom().getName(), show.getStartTime());
        jdbc.update("""
                INSERT INTO notifications.confirmation_deliveries (event_id, mode, status)
                VALUES (?, ?, ?)
                """, id, mode.name(), recipient == null || recipient.isBlank() ? "SKIPPED" : "PENDING");
    }
}
