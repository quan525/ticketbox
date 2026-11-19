package com.example.ticketbox.showseat.repository;

import com.example.ticketbox.entity.ShowSeat;
import com.example.ticketbox.enums.SeatStatus;
import com.example.ticketbox.showseat.dto.response.ShowSeatRes;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import jakarta.persistence.LockModeType;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;

public interface ShowSeatRepository extends JpaRepository<ShowSeat, Integer> {

    List<ShowSeat> findByShowId(Integer showId);

    @Query("""
            select screening.id as showId, screening.startTime as startsAt,
                   movie.id as movieId, movie.title as movieTitle, room.name as roomName,
                   seat.rowLabel as rowLabel, seat.seatNumber as seatNumber,
                   ss.id as showSeatId, ss.price as price, ss.status as status, ss.heldUntil as heldUntil
            from ShowSeat ss
            join ss.show screening
            join screening.movie movie
            join screening.room room
            join ss.seat seat
            where screening.startTime >= :start and screening.startTime < :end
              and movie.archived = false and lower(movie.title) like :titlePattern escape '!'
            order by screening.startTime, screening.id, seat.rowLabel, seat.seatNumber
            """)
    List<DiscoverySeat> findDiscoverySeats(@Param("start") LocalDateTime start,
                                           @Param("end") LocalDateTime end,
                                           @Param("titlePattern") String titlePattern);

    interface DiscoverySeat {
        Integer getShowId();
        LocalDateTime getStartsAt();
        Integer getMovieId();
        String getMovieTitle();
        String getRoomName();
        String getRowLabel();
        int getSeatNumber();
        Integer getShowSeatId();
        BigDecimal getPrice();
        SeatStatus getStatus();
        Instant getHeldUntil();
    }

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select ss from ShowSeat ss where ss.seat.id = :seatId order by ss.id")
    List<ShowSeat> lockByPhysicalSeat(@Param("seatId") Integer seatId);

    List<ShowSeat> findByShowIdAndSeatIdIn(Integer showId, List<Integer> seatIds);

    List<ShowSeat> findByIdIn(List<Integer> ids);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select ss from ShowSeat ss where ss.id in :ids order by ss.id")
    List<ShowSeat> findByIdInForUpdate(@Param("ids") List<Integer> ids);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select ss from ShowSeat ss where ss.show.id = :showId order by ss.id")
    List<ShowSeat> findByShowIdForUpdate(@Param("showId") Integer showId);

    boolean existsByIdInAndStatus(
            List<Integer> ids,
            SeatStatus status
    );

    List<ShowSeatRes> getShowSeatsByShow(Integer showId);

    boolean existsByShowIdAndSeatId(Integer showId, Integer seatId);
}
