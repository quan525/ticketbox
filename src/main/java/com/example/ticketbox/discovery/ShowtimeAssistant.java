package com.example.ticketbox.discovery;

import com.example.ticketbox.discovery.DiscoveryController.AssistantRequest;
import com.example.ticketbox.discovery.DiscoveryController.AssistantResult;
import com.example.ticketbox.discovery.DiscoveryController.AssistantStatus;
import com.example.ticketbox.discovery.DiscoveryController.BudgetComparison;
import com.example.ticketbox.discovery.DiscoveryController.Filters;
import com.example.ticketbox.discovery.DiscoveryController.SearchRequest;
import com.example.ticketbox.discovery.DiscoveryController.TimeComparison;
import com.example.ticketbox.discovery.OllamaIntentClient.Clarification;
import com.example.ticketbox.discovery.OllamaIntentClient.DateMode;
import com.example.ticketbox.discovery.OllamaIntentClient.Intent;
import com.example.ticketbox.discovery.OllamaIntentClient.IntentStatus;
import com.example.ticketbox.discovery.OllamaIntentClient.Language;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import jakarta.validation.Validator;
import org.springframework.stereotype.Service;

import java.time.DateTimeException;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.TemporalAdjusters;
import java.util.Locale;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;

@Service
class ShowtimeAssistant {
    private static final String UNAVAILABLE = "The showtime assistant is unavailable. You can still use the filters below.";

    private final OllamaIntentClient model;
    private final DiscoveryService discovery;
    private final Validator validator;
    private final MeterRegistry meters;
    private final Semaphore modelSlot = new Semaphore(1);
    private long lastModelStart;

    ShowtimeAssistant(OllamaIntentClient model, DiscoveryService discovery, Validator validator, MeterRegistry meters) {
        this.model = model;
        this.discovery = discovery;
        this.validator = validator;
        this.meters = meters;
    }

    boolean isEnabled() {
        return model.isEnabled();
    }

    AssistantResult ask(AssistantRequest request) {
        var timer = Timer.start(meters);
        AssistantResult result = answer(request);
        timer.stop(meters.timer("ticketbox.discovery.assistant", "outcome", result.status().name()));
        return result;
    }

    private AssistantResult answer(AssistantRequest request) {
        if (!isEnabled()) return unavailable();
        var zone = DiscoveryService.parseZone(request.timeZone());
        var today = LocalDate.now(zone);
        if (!modelSlot.tryAcquire()) return busy();
        Intent intent;
        try {
            long now = System.nanoTime();
            if (lastModelStart != 0 && now - lastModelStart < TimeUnit.SECONDS.toNanos(1)) return busy();
            lastModelStart = now;
            intent = model.interpret(request.prompt().strip(), today, zone);
        } finally {
            modelSlot.release();
        }

        if (intent == null || intent.status() == null || intent.language() == null) return unavailable();
        if (intent.status() == IntentStatus.CLARIFY || intent.clarification() != null) {
            Clarification reason = intent.clarification() == null ? Clarification.UNSUPPORTED : intent.clarification();
            return clarify(reason, intent.language());
        }
        if (intent.dateMode() == null) return unavailable();
        if (intent.movieTitle() != null && !request.prompt().toLowerCase(Locale.ROOT)
                .contains(intent.movieTitle().toLowerCase(Locale.ROOT))) {
            return clarify(Clarification.MOVIE, intent.language());
        }
        boolean dateNeedsValue = intent.dateMode() == DateMode.WEEKDAY || intent.dateMode() == DateMode.EXACT;
        if (dateNeedsValue != (intent.dateValue() != null)
                || (intent.timeComparison() != null && intent.earliestTime() == null)
                || (intent.budgetComparison() != null && intent.maxTotalVnd() == null)) return unavailable();

        Filters filters;
        try {
            filters = toFilters(intent, today);
        } catch (DateTimeException | IllegalArgumentException invalidIntent) {
            return unavailable();
        }
        if (!validator.validate(filters).isEmpty()) return unavailable();

        SearchRequest search = new SearchRequest(request.timeZone(), filters);
        try {
            return new AssistantResult(AssistantStatus.MATCHES, null, filters, discovery.search(search));
        } catch (IllegalArgumentException dateOutOfRange) {
            return clarify(Clarification.DATE, intent.language());
        }
    }

    private Filters toFilters(Intent intent, LocalDate today) {
        String dateValue = intent.dateValue() == null ? "" : intent.dateValue();
        LocalDate date = switch (intent.dateMode()) {
            case ANY -> null;
            case TODAY -> today;
            case TOMORROW -> today.plusDays(1);
            case WEEKDAY -> today.with(TemporalAdjusters.nextOrSame(DayOfWeek.valueOf(dateValue)));
            case EXACT -> LocalDate.parse(dateValue);
        };
        LocalTime earliest = intent.earliestTime() == null ? null : LocalTime.parse(intent.earliestTime());
        return new Filters(intent.movieTitle(), date, earliest,
                intent.timeComparison() == TimeComparison.GT ? TimeComparison.GT : TimeComparison.GTE,
                intent.seatCount() == null ? DiscoveryService.DEFAULT_SEAT_COUNT : intent.seatCount(), intent.maxTotalVnd(),
                intent.budgetComparison() == BudgetComparison.LT ? BudgetComparison.LT : BudgetComparison.LTE);
    }

    private AssistantResult clarify(Clarification reason, Language language) {
        boolean vietnamese = language == Language.VI;
        String message = switch (reason) {
            case DATE -> vietnamese ? "Bạn muốn xem vào ngày nào trong 14 ngày tới?" : "Which day in the next 14 days works for you?";
            case TIME -> vietnamese ? "Bạn muốn xem sớm nhất lúc mấy giờ?" : "What is the earliest showtime that works for you?";
            case SEATS -> vietnamese ? "Bạn cần bao nhiêu ghế cạnh nhau, từ 1 đến 6?" : "How many seats together do you need, from 1 to 6?";
            case BUDGET -> vietnamese ? "Tổng ngân sách của bạn là bao nhiêu đồng?" : "What is your total budget in VND?";
            case MOVIE -> vietnamese ? "Bạn muốn xem phim nào?" : "Which movie would you like to see?";
            case UNSUPPORTED -> vietnamese ? "Hãy mô tả suất chiếu bạn muốn tìm theo phim, ngày, giờ, số ghế hoặc ngân sách."
                    : "Describe the screening you want using a movie, date, time, seat count, or budget.";
        };
        return new AssistantResult(AssistantStatus.CLARIFY, message, null, null);
    }

    private AssistantResult unavailable() {
        return new AssistantResult(AssistantStatus.UNAVAILABLE, UNAVAILABLE, null, null);
    }

    private AssistantResult busy() {
        return new AssistantResult(AssistantStatus.BUSY, "The assistant is busy. Try again or use the filters below.", null, null);
    }
}
