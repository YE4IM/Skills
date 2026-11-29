# Upstream evidence and compatibility boundaries

Use [Recheck during deployment](#recheck-during-deployment) for the image and account in front of you. Sections from [Targeted source review on 2026-11-10](#targeted-source-review-on-2026-11-10) onward are archived evidence for the revisions named there. They are not the procedure, and they do not prove a newly selected image behaves the same way. A dated review is not a runtime acceptance result.

## Source authority and limits

Product support boundaries come from Ghost and Proton; the proxy and Bridge
container maintainers define their community integration contracts. Locked Laravel
and Symfony source establishes native option handling, not vendor endorsement.
If documentation and the selected release disagree, record the conflict and resolve
it before mutation. Never silently substitute local patches for upstream behavior.

- [Ghost's newsletter support boundary](https://docs.ghost.org/faq/mailgun-newsletters):
  native newsletters officially support the Mailgun bulk API. This community proxy
  does not become an official backend by reproducing that interface.
- [Proton sending limits](https://proton.me/support/email-sending-limits): Mail is
  not designed for bulk mailing. Token eligibility and successful tests alone do
  not establish suitability for a production newsletter. Check current guidance
  and account-specific suitability; no universal safe subscriber count is known.
- [Proton Bridge TLS model](https://proton.me/support/bridge-ssl-connection-issue):
  official Bridge uses a local loopback connection and a generated certificate.
  Docker relaying is the unofficial container project's extension, not Proton's
  documented official topology. Validate certificate trust and hostname; the skill
  no longer offers verification bypasses.

## Source revision

The previous review recorded the inspected proxy source tree as
`fb35a74000fe70e7d49f46cae3c895674571ea20`. Downloaded README, five docs, .env.example,
mail.php, queue.php, Dockerfile, entrypoint and Procfile were checked against their Git blob
hashes in that tree. Links below use that immutable revision where applicable.
The deployed image must be checked independently; a repository revision does not
prove a registry image contains the same code.

## Manual-to-skill checks

| Topic | Primary source | Result and treatment |
|---|---|---|
| Native newsletters vs transactional SMTP | [Ghost FAQ](https://docs.ghost.org/faq/mailgun-newsletters) | Preserved the separate paths; proxy is a community workaround |
| Nested env and precedence | [Ghost configuration](https://docs.ghost.org/config#running-ghost-with-config-env-variables) | Double underscores and env priority confirmed; explicit Compose injection added |
| Proxy auth, mailers and analytics | [Configuration](https://github.com/eznix86/mailgun-proxy-for-ghost/blob/fb35a74000fe70e7d49f46cae3c895674571ea20/docs/configuration.md) | MAILGUN_API_KEY is shared Basic password; MAIL_MAILER and OUTBOX_PROVIDER aligned; SMTP has local accepted/failure events, no remote analytics ingestor |
| Origin and Ghost config | [Ghost setup](https://github.com/eznix86/mailgun-proxy-for-ghost/blob/fb35a74000fe70e7d49f46cae3c895674571ea20/docs/ghost-setup.md) | Dedicated origin root and complete configuration confirmed; upstream recommends config file, while this recipe uses explicitly injected env as a deliberate Docker choice |
| Database, worker and dashboard | [Deployment](https://github.com/eznix86/mailgun-proxy-for-ghost/blob/fb35a74000fe70e7d49f46cae3c895674571ea20/docs/deployment.md) | /data SQLite, startup migrations, bundled worker and first-user registration confirmed; create admin before public access |
| Send/event contract | [How it works](https://github.com/eznix86/mailgun-proxy-for-ghost/blob/fb35a74000fe70e7d49f46cae3c895674571ea20/docs/how-it-works.md) | SMTP is per-recipient; Resend batch idempotency must not be generalized to SMTP |
| Suppression and click tracking | [Troubleshooting](https://github.com/eznix86/mailgun-proxy-for-ghost/blob/fb35a74000fe70e7d49f46cae3c895674571ea20/docs/troubleshooting.md) | Suppression-removal routes are logged no-ops; provider click tracking should stay off when Ghost rewrites links |
| Native SMTP configuration | [mail.php](https://github.com/eznix86/mailgun-proxy-for-ghost/blob/fb35a74000fe70e7d49f46cae3c895674571ea20/config/mail.php) | Upstream exposes MAIL_URL; locked Laravel parses its query into SMTP options. Use native require_tls/timeout options, no source patch |
| Container bootstrap | [Dockerfile](https://github.com/eznix86/mailgun-proxy-for-ghost/blob/fb35a74000fe70e7d49f46cae3c895674571ea20/Dockerfile), [entrypoint](https://github.com/eznix86/mailgun-proxy-for-ghost/blob/fb35a74000fe70e7d49f46cae3c895674571ea20/docker/fpm/entrypoint-fpm.sh) | Config path, UID 82 and env-based key persistence checked; extract from stopped container; retain key in private env configuration |
| Retry defaults | [Procfile](https://github.com/eznix86/mailgun-proxy-for-ghost/blob/fb35a74000fe70e7d49f46cae3c895674571ea20/docker/fpm/Procfile) | Bundled worker uses three tries, 90-second timeout; sleep is not SMTP pacing |
| Bridge tags and initialization | [Bridge README](https://github.com/shenxn/protonmail-bridge-docker#readme), [entrypoint](https://github.com/shenxn/protonmail-bridge-docker/blob/master/build/entrypoint.sh) | Architecture differs by tag; init creates GPG/pass state; runtime relays internal 25 to 1025. Existing stores use scoped re-login, not fresh init |
| SMTP token entitlement | [Proton SMTP manual](https://proton.me/support/smtp-submission) | Current manual includes paid Mail plans with custom-domain addresses, port 587 STARTTLS; removed business-only assertion |

## Local choices and unresolved runtime checks

These are local integration guidance, not upstream feature promises:

- A missing Bridge dependency is a release/architecture compatibility failure.
  Choose a fixed upstream release or documented build; do not prescribe local
  package injection based on the historical Bridge 3.27.1 observation.
- Bridge trust requires both trusted certificate material and a matching hostname.
  If those cannot be configured through the selected runtime's supported interface,
  report the route blocked rather than disabling peer or hostname verification.
- HealthController warning scoping is an upstream issue; report irrelevant
  Resend warnings without rewriting application checks.
- The inspected proxy docs have no general Proton SMTP limiter setting. See
  [operations](operations.md#throttling-retries-bounces-and-duplicates) for worker
  defaults, local retry_after tuning, timeout ordering and ambiguous-send handling;
  compare the deployed image's [queue configuration](https://github.com/eznix86/mailgun-proxy-for-ghost/blob/fb35a74000fe70e7d49f46cae3c895674571ea20/config/queue.php)
  before applying that guidance.
- Upstream text mentions both provider event clicks and Ghost's own rewritten links.
  Treat these as separate paths and test the latter; do not promise universal click
  statistics solely because an SMTP send succeeded.
- No verified daily sending quota or safe list-size threshold is supplied. Check
  the live account's limits, provider terms and measured delivery before a campaign.
- Direct SMTP is an optional simplification supported by Proton's current manual;
  it still needs the Mailgun-compatible proxy for Ghost native newsletters.

## Recheck during deployment

Recheck the affected contract when any trigger below occurs; unchanged evidence
can be reused when its source/image mapping and deployment assumptions still hold.
Check live account entitlements/limits before a new deployment or campaign regardless
of code pinning. A dated source review is not a runtime acceptance result.

| Trigger | Recheck |
|---|---|
| Proxy image digest, architecture or source changes | Image/source mapping, config, entrypoint, internal port, migrations, worker/retry behavior, API/event schema, registration; isolated target acceptance |
| PHP, Laravel/Symfony lockfile, mail.php or MAIL_URL changes | Exact supported options and effective transport; native URL parsing, certificate/hostname verification, fail-closed STARTTLS and one intended-transport test |
| Bridge image, runtime binary, persisted store or certificate changes | CLI/init behavior, library needs, store compatibility, locks, fingerprint/SAN/trust and affected clients |
| Ghost or Nodemailer changes, mail source/precedence changes | Effective bulk/transactional configuration for the affected path, TLS options, native tests, event polling/link behavior when relevant |
| SMTP provider, credentials/sender, network/origin or trust route changes | Entitlements/DNS, reachability, origin/auth, transport/TLS, correlation and authorized receipt; preserve unrelated paths |
| Worker concurrency, timeout, retry_after, job code or pacing changes | Retry timing, pause/quarantine procedure, reservation overlap and measured pacing before dispatch |

## Targeted source review on 2026-11-10

The previous review recorded re-fetching selected proxy files at the same immutable
revision and checking their Git blob hashes against its tree. Its composer.lock pins Laravel 13.9.0 and
Symfony Mailer 8.0.8; their exact locked source was inspected for option handling.
This adds source evidence only, without certifying an image or SMTP delivery.

- [Event query](https://github.com/eznix86/mailgun-proxy-for-ghost/blob/fb35a74000fe70e7d49f46cae3c895674571ea20/app/Actions/Mailgun/ListMailgunEvents.php)
  filters recipient, time and stored message ID; tags are not filtered. The
  [contract tests](https://github.com/eznix86/mailgun-proxy-for-ghost/blob/fb35a74000fe70e7d49f46cae3c895674571ea20/tests/Feature/GhostMailgunEventsContractTest.php)
  document why POST response ID and event message-id need not round-trip.
- [Registration](https://github.com/eznix86/mailgun-proxy-for-ghost/blob/fb35a74000fe70e7d49f46cae3c895674571ea20/app/Support/Registration.php)
  is available only with no users. Its
  [tests](https://github.com/eznix86/mailgun-proxy-for-ghost/blob/fb35a74000fe70e7d49f46cae3c895674571ea20/tests/Feature/Auth/RegistrationTest.php)
  expect an existing-user GET to redirect and POST to return 403.
- Locked [Laravel MailManager](https://github.com/laravel/framework/blob/a0c6ad03b380287015287d8d5a0fa2459e2332fd/src/Illuminate/Mail/MailManager.php)
  passes SMTP config to Dsn options. Locked
  [Symfony factory](https://github.com/symfony/mailer/blob/ca5f6edaf8780ece814404b58a4482b22b509c56/Transport/Smtp/EsmtpTransportFactory.php)
  honors require_tls and exposes per-transport max_per_second; its
  [transport](https://github.com/symfony/mailer/blob/ca5f6edaf8780ece814404b58a4482b22b509c56/Transport/Smtp/EsmtpTransport.php)
  exposes isTlsRequired and rejects a connection without required TLS.

## Native-configuration revision on 2026-11-10

Re-fetched the pinned proxy deployment/configuration/Ghost-setup docs, mail.php,
Dockerfile and entrypoint, plus the locked MailManager, ConfigurationUrlParser and
EsmtpTransportFactory, SocketStream and KeyGenerateCommand; the composer.lock
versions/references were also reconfirmed. This pass checked their contents; it did not repeat the
previous tree-wide Git blob verification or run an image. Bridge README/entrypoint
were read from mutable master and must be checked against the selected image.

The locked [ConfigurationUrlParser](https://github.com/laravel/framework/blob/a0c6ad03b380287015287d8d5a0fa2459e2332fd/src/Illuminate/Support/ConfigurationUrlParser.php)
merges URL host/port and query options over the base mailer config, retaining
username/password when URL userinfo is absent. Query `true` becomes boolean true.
MailManager resolves that URL before constructing the SMTP transport and applies
`timeout` to its socket. This supports a credential-free endpoint URL such as
`smtp://smtp.protonmail.ch:587?require_tls=true&timeout=30` together with separate
MAIL_USERNAME/MAIL_PASSWORD, without replacing mail.php. The timeout value is a
local choice; native support does not make it an upstream recommended value.

Native configuration owns TLS settings; do not apply local PHP/controller patches,
ad-hoc dependency injection, or manual lock removal. Back up any legacy deployment
overrides and replace them only after isolated acceptance, never deleting them blindly.

Note: `MAIL_URL` parsing above is source-verified; negative TLS tests and real delivery
remain deployment acceptance requirements. Local Python checks do not certify the PHP
SMTP transport.

Keep concrete commands/pass conditions in
[operations](operations.md#concrete-checks-for-the-inspected-source), route examples
and trust setup in [deployment](deployment.md), and core boundaries in SKILL.md.
Resolve images to digests and inspect source labels, configuration and bundled
runtime. Record date, architecture, Ghost version, proxy digest/source, Bridge image
and runtime, configuration hashes and acceptance results. If source and image differ,
resolve the mismatch before proceeding. Stop production sending when upstream
support requirements, provider suitability, pacing or delivery status are unresolved.

## VPS runtime verification on 2026-11-19

An isolated Linux amd64 Docker network used private HTTPS origins, a MySQL
database for Ghost, SQLite for the proxy and a STARTTLS-only capture sink.

| Component | Runtime and image |
|---|---|
| Ghost | 6.78.0, Node v22.23.5, `ghost@sha256:baa6dbff91a28ba36c526d1f6e761deb2efe3c238c630c3f318b62f258c2d76e` |
| Proxy | PHP 8.5.6, Laravel 13.6.0, Symfony Mailer 8.0.8, `ghcr.io/eznix86/mailgun-proxy-for-ghost@sha256:d3fbcd4f209ec27dbce81f8ff013ae8d09b833bbe5ac72715706b39fc575e33c` |
| Bridge | Package `3.19.0-1`, launcher 3.19.0, `shenxn/protonmail-bridge@sha256:3717b4441130675dc9131196de9f9c5287d2ea21b138d83b0486429e1737638a` |

The proxy image had no OCI source revision label. Its installed Laravel version
differs from the pinned Git source reviewed above. The following results apply
to the listed digests.

| Check | Observed result |
|---|---|
| Proxy POST and SMTP | The authenticated simple POST returned `200` and the literal `id` `message-id`, then produced one correlated `accepted` event and one capture. A separate HTTPS `302` containing an `id` was rejected by the acceptance helper. Effective Symfony settings required TLS and peer verification, with a 30-second socket timeout. |
| Event pagination | With `limit=1`, the proxy returned `/events/<cursor>` links. The helper followed three pages containing 1, 1 and 0 items and matched the intended subject once. |
| Ghost config precedence | With complete conflicting settings, the native request used the configured env origin, domain and key. Removing the env block made it use the Admin origin, domain and key. The isolated backend rejected that second key with the expected `401`. The loader check reported exact match and mismatch booleans without printing the values. |
| Ghost native preview | Ghost returned `204` and the proxy accepted the request. Both env-configured previews ended with a failed delivery and zero captures. Ghost supplied `h:Message-Id`. The worker passed an `UnstructuredHeader` where Symfony required `IdentificationHeader`. This pair fails the native preview gate. |
| Bridge certificate persistence | The default export had only the `127.0.0.1` IP SAN. CLI import and fresh-process export on the same `/root` data mount preserved the supplied fingerprint and DNS SAN. The export validated for the intended hostname and failed for a different hostname. In the isolated offline run, the SMTP relay's Bridge backend did not serve a peer certificate. Live STARTTLS and authenticated send still require an initialized Proton account. |
| SQLite rollback | Three real API submissions were held and backed up. After one candidate handoff, restoration with the same `APP_KEY` quarantined the handed-off and unknown jobs. Only the confirmed-unsent job added a capture. After 185 seconds with the restored worker active and `retry_after=180`, counts were still 1 handed off before rollback, 1 eligible and 0 unknown. Both `jobs` and `failed_jobs` were empty. |
| Proton inbox receipt | Requires a compatible Ghost/proxy pair, an authenticated and authorized Proton route, and an authorized recipient who can confirm receipt. |

Repeat the native preview gate on any candidate fix before using a production
account or enabling scheduling.
