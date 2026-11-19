# Showtime assistant and CI plan

Ticket Box accepts Vietnamese and English requests for a movie, a day, an earliest time, adjacent seats, and a total budget in VND. The model returns structured filters. Java resolves the date, validates the filters, and queries the same database-backed search as the manual form. The result opens the existing seat picker, which checks availability again. The model receives only the search text, date, and time zone. It has no booking or payment tools.

## Enable the assistant locally

Use an already installed model in Ollama on the same machine as Spring Boot. If operating without internet, configure Ollama's service with `OLLAMA_NO_CLOUD=1` before starting it. The application connects to the loopback interface only and never downloads a model. It enables the assistant when `TICKETBOX_AI_MODEL` names a local model. The default port is `11434`, configurable with `TICKETBOX_AI_PORT`.

Start an already built JAR with Java 17 to launch without resolving build dependencies.

```powershell
$env:TICKETBOX_AI_MODEL = 'qwen3:4b'
java -jar build/libs/ticketbox-0.0.1-SNAPSHOT.jar --spring.profiles.active=local
```

Try “Tìm 2 ghế cạnh nhau tối mai sau 19h, tổng dưới 250.000₫” or “Find 2 seats together tomorrow after 7 pm under 250,000 VND.” The selected filters stay editable. An unavailable, busy, or ambiguous assistant response leaves manual search usable. The assistant makes one model call per prompt and processes at most one at a time per app instance.

## GitHub Actions plan

| Stage | Proposed change | Model and network requirements |
| --- | --- | --- |
| Build PRs | Keep the existing Docker image build as the required check. Keep the assistant off by leaving `TICKETBOX_AI_MODEL` unset. | No model, Ollama service, or AI credentials. A cold GitHub-hosted runner still needs network access to check out the repository and download base images and dependencies. |
| Verify the contract | Once testing resumes, add a job with a local HTTP fixture that returns valid, ambiguous, malformed, and delayed Ollama responses. In an isolated database, verify both languages' expected filters, strict price and time comparisons, and manual fallback. | Loopback only at runtime. No inference or model downloads. Exercise the same adapter the application uses locally. |
| Evaluate the model | On demand, run the labeled Vietnamese and English prompt set on a trusted machine with a preloaded model, recording model version, intent match and latency. Keep this out of the required PR checks. | Local inference using the installed model. |
| Release | Continue gating Render auto-deploys on successful required checks. Keep the assistant off in deployments without an approved local model runtime. | No AI credentials or dependency on a hosted inference service. |

For a runner with no external network access, stage the checked-out source, tools, dependency caches, and base images before disconnecting it. Run npm in offline mode and Gradle with `--offline` against those caches. The normal GitHub-hosted workflow assumes connectivity during setup. [Existing Docker workflow](../.github/workflows/build.yml)

The repository currently limits automated verification to builds until testing resumes. [Repository instructions](../AGENTS.md)
