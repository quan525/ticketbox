package com.example.ticketbox.admission;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

interface AdmissionPassRepository extends JpaRepository<AdmissionPass, Long> {
    @Query("select p.bookingId from AdmissionPass p where p.codeDigest = :digest")
    Optional<Long> findBookingIdByDigest(@Param("digest") String digest);

    @EntityGraph(attributePaths = {"booking", "booking.show", "booking.show.movie", "booking.show.room"})
    List<AdmissionPass> findByCheckedInAtIsNotNullOrderByCheckedInAtDescBookingIdDesc(Pageable page);
}
