package com.example.ticketbox.discovery;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

@RestController
@RequestMapping("/discovery")
public class DiscoveryController {
    private final DiscoveryService discovery;
    private final ShowtimeAssistant assistant;

    public DiscoveryController(DiscoveryService discovery, ShowtimeAssistant assistant) {
        this.discovery = discovery;
        this.assistant = assistant;
    }

    @PostMapping("/search")
    public SearchResult search(@Valid @RequestBody SearchRequest request) {
        return discovery.search(request);
    }

    @GetMapping("/assistant")
    public AssistantConfig assistantConfig() {
        return new AssistantConfig(assistant.isEnabled());
    }

    @PostMapping("/assistant")
    public AssistantResult ask(@Valid @RequestBody AssistantRequest request) {
        return assistant.ask(request);
    }

    public record SearchRequest(
            @NotBlank(message = "Choose a time zone.") @Size(max = 64) String timeZone,
            @NotNull(message = "Search filters are required.") @Valid Filters filters
    ) {}

    public record Filters(
            @Size(max = 120, message = "Use at most 120 characters for the movie title.") String movieTitle,
            LocalDate date,
            LocalTime earliestTime,
            TimeComparison timeComparison,
            @Min(value = 1, message = "Choose between 1 and 6 seats.")
            @Max(value = 6, message = "Choose between 1 and 6 seats.") Integer seatCount,
            @DecimalMin(value = "0", message = "The total budget must be zero or more.") BigDecimal maxTotalVnd,
            BudgetComparison budgetComparison
    ) {}

    public enum BudgetComparison { LT, LTE }
    public enum TimeComparison { GT, GTE }

    public record AssistantConfig(boolean enabled) {}

    public record AssistantRequest(
            @NotBlank(message = "Choose a time zone.") @Size(max = 64) String timeZone,
            @NotBlank(message = "Describe the showtime you want.")
            @Size(max = 300, message = "Use at most 300 characters.") String prompt
    ) {}

    public enum AssistantStatus { MATCHES, CLARIFY, UNAVAILABLE, BUSY }

    public record AssistantResult(AssistantStatus status, String message, Filters filters, SearchResult search) {}

    public record SearchResult(Instant checkedAt, List<ShowOption> choices) {}

    public record ShowOption(
            Integer movieId, String movieTitle, Integer showId, Instant startsAt,
            String roomName, List<SuggestedSeat> seats, BigDecimal totalVnd
    ) {}

    public record SuggestedSeat(Integer showSeatId, String label) {}
}
