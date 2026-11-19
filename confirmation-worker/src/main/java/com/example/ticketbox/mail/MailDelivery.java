package com.example.ticketbox.mail;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.format.DateTimeFormatter;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

final class MailDelivery {
    record Message(String from, List<String> to, String subject, String text) {}
    record Result(String status, String reason, String receipt, long retryAfter) {
        static Result review(String reason) { return new Result("REVIEW", reason, null, 0); }
        static Result retry(String reason, long seconds) { return new Result("PENDING", reason, null, seconds); }
    }

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final DateTimeFormatter SHOW_TIME = DateTimeFormatter.ofPattern("dd MMM uuuu, HH:mm", Locale.ENGLISH);
    private static final URI ENDPOINT = URI.create("https://api.resend.com/emails");
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    private final String sender;
    private final URI bookingsPage;
    private final String apiKey;

    MailDelivery(String sender, URI site, String apiKey) {
        if (!"https".equals(site.getScheme()) || site.getHost() == null || site.getUserInfo() != null
                || site.getQuery() != null || site.getFragment() != null) {
            throw new IllegalArgumentException("CONFIRMATION_SITE_URL requires an HTTPS application URL");
        }
        this.sender = sender;
        this.bookingsPage = site.resolve("#bookings");
        this.apiKey = apiKey;
    }

    byte[] render(DeliveryQueue.Job job) {
        String when = job.showTime() == null ? "" : "\nScreening: " + SHOW_TIME.format(job.showTime()) + " (Vietnam time)";
        String body = "Your Ticket Box booking #" + job.booking() + " is confirmed.\n\n"
                + job.movie() + "\nRoom: " + job.room() + when
                + "\n\nSign in to view your booking and admission pass:\n" + bookingsPage;
        return JSON.writeValueAsBytes(new Message(sender, List.of(job.recipient()),
                "Ticket Box booking #" + job.booking() + " confirmed", body));
    }

    static String hash(byte[] body) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(body));
        } catch (NoSuchAlgorithmException unavailable) {
            throw new IllegalStateException("SHA-256 unavailable", unavailable);
        }
    }

    Result send(UUID event, byte[] body) throws InterruptedException {
        if (apiKey == null) return new Result("SIMULATED", "sandbox", "sandbox/" + event, 0);
        var request = HttpRequest.newBuilder(ENDPOINT).timeout(Duration.ofSeconds(15))
                .header("Authorization", "Bearer " + apiKey).header("Content-Type", "application/json")
                .header("Idempotency-Key", "ticketbox/" + event)
                .POST(HttpRequest.BodyPublishers.ofByteArray(body)).build();
        try {
            var response = http.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            int status = response.statusCode();
            if (status >= 200 && status < 300) {
                String receipt = JSON.readTree(response.body()).path("id").asString("");
                if (receipt.isBlank()) return Result.retry("missing_receipt", 0);
                return new Result("SENT", "accepted", receipt, 0);
            }
            String reason = "provider_" + status;
            if (status == 409) {
                String error = JSON.readTree(response.body()).path("name").asString("");
                if (!error.equals("concurrent_idempotent_requests")) return Result.review("idempotency_conflict");
            } else if (status != 408 && status != 429 && status < 500) {
                return new Result("FAILED", reason, null, 0);
            }
            long seconds = response.headers().firstValue("Retry-After").map(MailDelivery::retrySeconds).orElse(0L);
            return Result.retry(reason, seconds);
        } catch (IOException | JacksonException ambiguous) {
            return Result.retry("unconfirmed_response", 0);
        }
    }

    private static long retrySeconds(String value) {
        try { return Math.min(86400L, Math.max(0L, Long.parseLong(value))); }
        catch (NumberFormatException ignored) { return 0; }
    }
}
