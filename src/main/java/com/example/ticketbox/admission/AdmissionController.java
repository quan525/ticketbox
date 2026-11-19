package com.example.ticketbox.admission;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.security.Principal;
import java.util.List;

@RestController
@RequiredArgsConstructor
public class AdmissionController {
    private final AdmissionService admission;

    @PostMapping("/bookings/{bookingId}/admission-pass")
    public ResponseEntity<AdmissionService.CustomerPass> issue(@PathVariable Long bookingId, Principal actor) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(admission.issue(bookingId, actor.getName()));
    }

    @PostMapping("/admin/admissions/check-ins")
    public ResponseEntity<AdmissionService.CheckIn> checkIn(@Valid @RequestBody CheckInInput input, Principal actor) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(admission.checkIn(input.code(), actor.getName()));
    }

    @GetMapping("/admin/admissions/check-ins")
    public ResponseEntity<List<AdmissionService.CheckInEntry>> history() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(admission.history());
    }

    public record CheckInInput(@NotBlank(message = "Enter an admission pass code.")
                               @Size(max = 64, message = "Enter a valid Ticketbox pass code.") String code) {}
}
