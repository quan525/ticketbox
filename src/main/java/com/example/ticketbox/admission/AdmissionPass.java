package com.example.ticketbox.admission;

import com.example.ticketbox.entity.Booking;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.MapsId;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;
import lombok.Getter;

import java.time.Instant;

@Entity
@Getter
@Table(name = "admission_passes", indexes = @Index(name = "ix_admission_passes_checked_in_at", columnList = "checked_in_at"))
class AdmissionPass {
    @Id
    @Column(name = "booking_id")
    private Long bookingId;

    @MapsId
    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "booking_id")
    private Booking booking;

    @Column(name = "code_digest", nullable = false, unique = true, length = 64)
    private String codeDigest;

    @Column(name = "checked_in_at")
    private Instant checkedInAt;

    @Column(name = "checked_in_by")
    private String checkedInBy;

    @Column(name = "admitted_seats")
    private Integer admittedSeats;

    protected AdmissionPass() {}

    AdmissionPass(Booking booking) {
        this.booking = booking;
    }

    void replaceCode(String digest) {
        this.codeDigest = digest;
    }

    void checkIn(Instant checkedInAt, String checkedInBy, int admittedSeats) {
        this.checkedInAt = checkedInAt;
        this.checkedInBy = checkedInBy;
        this.admittedSeats = admittedSeats;
    }
}
