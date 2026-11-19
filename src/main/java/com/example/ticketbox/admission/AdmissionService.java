package com.example.ticketbox.admission;

import com.example.ticketbox.booking.dto.BookingMapper;
import com.example.ticketbox.booking.repository.BookingRepository;
import com.example.ticketbox.config.TicketboxTime;
import com.example.ticketbox.entity.Booking;
import com.example.ticketbox.enums.BookingStatus;
import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
public class AdmissionService {
    private static final Duration EARLY_ADMISSION = Duration.ofMinutes(30);
    private static final int RECENT_CHECK_INS = 50;
    private static final String CODE_PREFIX = "TB1-";
    private static final Pattern PASS_CODE = Pattern.compile("TB1-[A-Za-z0-9_-]{43}");
    private static final SecureRandom RANDOM = new SecureRandom();

    private final BookingRepository bookings;
    private final AdmissionPassRepository passes;
    private final BookingMapper bookingMapper;

    @Transactional
    public CustomerPass issue(Long bookingId, String owner) {
        Booking booking = bookings.findOwnedByIdForUpdate(bookingId, owner)
                .orElseThrow(() -> new EntityNotFoundException("Booking not found."));
        AdmissionWindow window = admissionWindow(booking);
        AdmissionPass pass = passes.findById(bookingId).orElseGet(() -> new AdmissionPass(booking));
        if (pass.getCheckedInAt() != null) return customerPass(booking, pass, window, null);
        if (!Instant.now().isBefore(window.closesAt())) {
            throw new IllegalStateException("This screening has ended.");
        }

        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String code = CODE_PREFIX + Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        pass.replaceCode(digest(code));
        passes.save(pass);
        return customerPass(booking, pass, window, code);
    }

    @Transactional
    public CheckIn checkIn(String submittedCode, String staff) {
        String code = submittedCode.trim();
        if (!PASS_CODE.matcher(code).matches()) throw new IllegalArgumentException("Enter a valid Ticketbox pass code.");
        String digest = digest(code);
        Long bookingId = passes.findBookingIdByDigest(digest).orElseThrow(AdmissionService::invalidPass);

        // Issuing and redeeming both lock the booking before loading the current pass.
        Booking booking = bookings.findByIdForUpdate(bookingId).orElseThrow(AdmissionService::invalidPass);
        AdmissionPass pass = passes.findById(bookingId)
                .filter(current -> current.getCodeDigest().equals(digest)).orElseThrow(AdmissionService::invalidPass);
        AdmissionWindow window = admissionWindow(booking);
        if (pass.getCheckedInAt() != null) return new CheckIn(CheckInStatus.ALREADY_CHECKED_IN, entry(pass), window.opensAt());

        Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS);
        if (now.isBefore(window.opensAt())) return new CheckIn(CheckInStatus.TOO_EARLY, null, window.opensAt());
        if (!now.isBefore(window.closesAt())) return new CheckIn(CheckInStatus.SCREENING_ENDED, null, window.opensAt());

        pass.checkIn(now, staff, booking.getBookingSeats().size());
        return new CheckIn(CheckInStatus.CHECKED_IN, entry(pass), window.opensAt());
    }

    @Transactional(readOnly = true)
    public List<CheckInEntry> history() {
        return passes.findByCheckedInAtIsNotNullOrderByCheckedInAtDescBookingIdDesc(PageRequest.of(0, RECENT_CHECK_INS))
                .stream().map(this::entry).toList();
    }

    private AdmissionWindow admissionWindow(Booking booking) {
        if (booking.getStatus() != BookingStatus.CONFIRMED || booking.getBookingSeats().isEmpty()) {
            throw new IllegalStateException("Admission passes require a confirmed booking with seats.");
        }
        var show = booking.getShow();
        if (show.getStartTime() == null || show.getEndTime() == null || !show.getEndTime().isAfter(show.getStartTime())) {
            throw new IllegalStateException("An admission pass requires a scheduled screening.");
        }
        return new AdmissionWindow(show.getStartTime().atZone(TicketboxTime.CINEMA_ZONE).toInstant().minus(EARLY_ADMISSION),
                show.getEndTime().atZone(TicketboxTime.CINEMA_ZONE).toInstant());
    }

    private CustomerPass customerPass(Booking booking, AdmissionPass pass, AdmissionWindow window, String code) {
        var details = bookingMapper.toResponse(booking);
        return new CustomerPass(code, details.getMovieTitle(), details.getRoomName(), details.getSeats(),
                window.opensAt(), window.closesAt(), pass.getCheckedInAt());
    }

    private CheckInEntry entry(AdmissionPass pass) {
        Booking booking = pass.getBooking();
        var show = booking.getShow();
        return new CheckInEntry(booking.getId(), show.getMovie().getTitle(), show.getRoom().getName(),
                pass.getAdmittedSeats(), pass.getCheckedInAt(), pass.getCheckedInBy());
    }

    private static String digest(String code) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(code.getBytes(StandardCharsets.US_ASCII)));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException("SHA-256 is unavailable.", impossible);
        }
    }

    private static EntityNotFoundException invalidPass() {
        return new EntityNotFoundException("Admission pass not found. Ask the customer to open their current pass.");
    }

    private record AdmissionWindow(Instant opensAt, Instant closesAt) {}

    public enum CheckInStatus { CHECKED_IN, ALREADY_CHECKED_IN, TOO_EARLY, SCREENING_ENDED }

    public record CustomerPass(String code, String movieTitle, String roomName, List<String> seats,
                               Instant opensAt, Instant closesAt, Instant checkedInAt) {}

    public record CheckIn(CheckInStatus status, CheckInEntry entry, Instant opensAt) {}

    public record CheckInEntry(Long bookingId, String movieTitle, String roomName, int seatCount,
                               Instant checkedInAt, String checkedInBy) {}
}
