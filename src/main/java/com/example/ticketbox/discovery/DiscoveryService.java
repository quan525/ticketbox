package com.example.ticketbox.discovery;

import com.example.ticketbox.discovery.DiscoveryController.BudgetComparison;
import com.example.ticketbox.discovery.DiscoveryController.Filters;
import com.example.ticketbox.discovery.DiscoveryController.SearchRequest;
import com.example.ticketbox.discovery.DiscoveryController.SearchResult;
import com.example.ticketbox.discovery.DiscoveryController.ShowOption;
import com.example.ticketbox.discovery.DiscoveryController.SuggestedSeat;
import com.example.ticketbox.discovery.DiscoveryController.TimeComparison;
import com.example.ticketbox.enums.SeatStatus;
import com.example.ticketbox.showseat.repository.ShowSeatRepository;
import com.example.ticketbox.showseat.repository.ShowSeatRepository.DiscoverySeat;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.stream.Collectors;

import static com.example.ticketbox.config.TicketboxTime.CINEMA_ZONE;

@Service
public class DiscoveryService {
    private static final int DEFAULT_SEARCH_DAYS = 7;
    private static final int MAX_SEARCH_DAYS = 14;
    static final int DEFAULT_SEAT_COUNT = 2;
    private static final int MAX_RESULTS = 3;

    private final ShowSeatRepository seats;

    public DiscoveryService(ShowSeatRepository seats) {
        this.seats = seats;
    }

    @Transactional(readOnly = true)
    public SearchResult search(SearchRequest request) {
        Filters filters = request.filters();
        ZoneId viewerZone = parseZone(request.timeZone());
        Instant now = Instant.now();
        LocalDate today = now.atZone(viewerZone).toLocalDate();
        LocalDate date = filters.date();
        if (date != null && (date.isBefore(today) || !date.isBefore(today.plusDays(MAX_SEARCH_DAYS)))) {
            throw new IllegalArgumentException("Choose a date within the next 14 days.");
        }

        Instant start = date == null ? now : date.atStartOfDay(viewerZone).toInstant();
        LocalDate endDate = date == null ? today.plusDays(DEFAULT_SEARCH_DAYS) : date.plusDays(1);
        Instant end = endDate.atStartOfDay(viewerZone).toInstant();
        var candidates = seats.findDiscoverySeats(LocalDateTime.ofInstant(start, CINEMA_ZONE),
                LocalDateTime.ofInstant(end, CINEMA_ZONE), titlePattern(filters.movieTitle()));
        var byShow = candidates.stream()
                .filter(seat -> matchesTime(seat, filters, viewerZone, now))
                .collect(Collectors.groupingBy(DiscoverySeat::getShowId, LinkedHashMap::new, Collectors.toList()));
        List<ShowOption> results = byShow.values().stream()
                .map(showSeats -> bestOption(showSeats, filters, now))
                .filter(Objects::nonNull)
                .sorted(Comparator.comparing(ShowOption::totalVnd).thenComparing(ShowOption::startsAt)
                        .thenComparing(ShowOption::showId))
                .limit(MAX_RESULTS)
                .toList();
        return new SearchResult(now, results);
    }

    private ShowOption bestOption(List<DiscoverySeat> showSeats, Filters filters, Instant now) {
        int count = filters.seatCount() == null ? DEFAULT_SEAT_COUNT : filters.seatCount();
        var rows = showSeats.stream()
                .collect(Collectors.groupingBy(DiscoverySeat::getRowLabel, LinkedHashMap::new, Collectors.toList()));
        ShowOption best = null;
        for (List<DiscoverySeat> row : rows.values()) {
            // The seat picker draws an aisle immediately before this position in the full row.
            int aisle = row.size() / 2;
            for (int first = 0; first + count <= row.size(); first++) {
                if (first < aisle && first + count > aisle) continue;
                var group = row.subList(first, first + count);
                if (!isAvailableGroup(group, now)) continue;
                BigDecimal total = group.stream().map(DiscoverySeat::getPrice).reduce(BigDecimal.ZERO, BigDecimal::add);
                if (!withinBudget(total, filters) || (best != null && total.compareTo(best.totalVnd()) >= 0)) continue;
                DiscoverySeat sample = group.get(0);
                var labels = group.stream().map(seat -> new SuggestedSeat(seat.getShowSeatId(),
                        seat.getRowLabel() + seat.getSeatNumber())).toList();
                best = new ShowOption(sample.getMovieId(), sample.getMovieTitle(), sample.getShowId(),
                        sample.getStartsAt().atZone(CINEMA_ZONE).toInstant(), sample.getRoomName(), labels, total);
            }
        }
        return best;
    }

    private boolean isAvailableGroup(List<DiscoverySeat> group, Instant now) {
        int expectedNumber = group.get(0).getSeatNumber();
        for (DiscoverySeat seat : group) {
            boolean expiredHold = seat.getStatus() == SeatStatus.PENDING && seat.getHeldUntil() != null
                    && !seat.getHeldUntil().isAfter(now);
            if (seat.getSeatNumber() != expectedNumber || (seat.getStatus() != SeatStatus.AVAILABLE && !expiredHold)) {
                return false;
            }
            expectedNumber++;
        }
        return true;
    }

    private boolean withinBudget(BigDecimal total, Filters filters) {
        if (filters.maxTotalVnd() == null) return true;
        int comparison = total.compareTo(filters.maxTotalVnd());
        return comparison < 0 || (comparison == 0 && filters.budgetComparison() != BudgetComparison.LT);
    }

    private boolean matchesTime(DiscoverySeat seat, Filters filters, ZoneId zone, Instant now) {
        var localStart = seat.getStartsAt().atZone(CINEMA_ZONE).withZoneSameInstant(zone);
        if (!localStart.toInstant().isAfter(now)) return false;
        if (filters.earliestTime() == null) return true;
        int comparison = localStart.toLocalTime().compareTo(filters.earliestTime());
        return comparison > 0 || (comparison == 0 && filters.timeComparison() != TimeComparison.GT);
    }

    private String titlePattern(String title) {
        if (title == null || title.isBlank()) return "%";
        String escaped = title.strip().toLowerCase(Locale.ROOT).replace("!", "!!").replace("%", "!%").replace("_", "!_");
        return "%" + escaped + "%";
    }

    static ZoneId parseZone(String timeZone) {
        try {
            return ZoneId.of(timeZone);
        } catch (DateTimeException invalidZone) {
            throw new IllegalArgumentException("Choose a valid time zone.");
        }
    }
}
