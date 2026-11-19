FROM gradle:9.2.1-jdk17-alpine AS builder
WORKDIR /worker
COPY build.gradle settings.gradle ./
COPY src ./src
RUN gradle installDist --no-daemon

FROM eclipse-temurin:17-jre-alpine
RUN addgroup -S ticketbox && adduser -S ticketbox -G ticketbox
WORKDIR /worker
COPY --from=builder /worker/build/install/confirmation-worker/lib ./lib
USER ticketbox
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=70.0", "-cp", "/worker/lib/*", "com.example.ticketbox.mail.ConfirmationWorker"]
