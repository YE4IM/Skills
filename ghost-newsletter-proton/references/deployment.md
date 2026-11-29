# Deployment reference

Contents: route selection; common Compose; native TLS configuration; Bridge; TLS trust;
startup; origin/admin; newsletter cutover; optional transactional mail.
Commands run on the deployment host in its private deployment directory. Replace
service names and example values with inspected values. This document is a
version-sensitive recipe. Recheck the selected image with [upstream triggers](upstream.md#recheck-during-deployment). Do not treat the dated reviews in that file as the current procedure.

## 1. Prepare and select the SMTP route

Use a separate directory such as `/opt/newsletter`; retain the existing Ghost
stack. Set `umask 077`. Back up as described in [operations](operations.md).
Validate domain records against Proton's domain dashboard, including the actual
DKIM selectors (DKIM can be CNAME, so a TXT-only probe is insufficient).

For **direct SMTP**, verify the account can generate a token for the intended
custom-domain sender. Proton's documented endpoint is `smtp.protonmail.ch:587`
with STARTTLS; use the token's address and password, never the account password.
Use a separate token for each client/address as Proton recommends; do not reuse
an unrelated transactional client's token. Skip Bridge initialization and trust setup.
This endpoint supports application SMTP; it does not establish bulk-mail suitability.
Apply the compliance gate in SKILL.md before planning a production campaign.

For **Bridge**, inspect the chosen image's architecture and entrypoint. Use an
upstream image that runs successfully on the target architecture. If a dependency
such as libfido2 is missing, record the failure and use a fixed upstream release
or its documented build procedure; do not install ad hoc packages into the image.
Inspect runtime version too: Bridge can update binaries inside `/root`, independently
of the image digest. Image pinning alone cannot roll that update back.

## 2. Private configuration and Compose

Create `.env` for Compose interpolation with these resolved values:

```dotenv
PROXY_IMAGE=ghcr.io/eznix86/mailgun-proxy-for-ghost@sha256:<resolved-digest>
GHOST_NETWORK=<existing-network-name>
```

Only the Bridge route adds BRIDGE_IMAGE (see its block below). Do not paste
unresolved placeholders into a live deployment.

Create `newsletter-proxy.env` with mode 600. Its directory must be private;
secret env files remain 600. Mounted trust files must be readable by the client UID:

```dotenv
APP_NAME=NewsletterProxy
APP_ENV=production
APP_DEBUG=false
APP_KEY=<generated-before-start>
APP_URL=https://mg.example.com
LOG_CHANNEL=stderr
LOG_LEVEL=info
DB_CONNECTION=sqlite
DB_DATABASE=/data/database.sqlite
SESSION_DRIVER=database
QUEUE_CONNECTION=database
DB_QUEUE_RETRY_AFTER=180
CACHE_STORE=database
MAIL_MAILER=smtp
OUTBOX_PROVIDER=smtp
MAIL_FROM_ADDRESS=mail@example.com
MAIL_FROM_NAME='Example Site'
MAILGUN_API_KEY=<random-shared-secret>
```

DB_QUEUE_RETRY_AFTER=180 is a local tuning choice for the inspected worker's
90-second timeout, not an upstream default. Confirm timeout ordering as described
in operations before sending.

Choose **exactly one** route block and append it to the common proxy env.
Use the upstream `MAIL_URL` entry for endpoint/TLS/timeout, with credentials in
`MAIL_USERNAME` and `MAIL_PASSWORD`. The locked Laravel parser retains those
credentials when the URL omits userinfo. Remove conflicting endpoint variables;
never copy credentials into URL query parameters. This uses existing upstream
configuration, not a new `MAIL_REQUIRE_TLS` or `MAIL_VERIFY_PEER` switch.

### Route A: direct SMTP (default for a new eligible send-only setup)

```dotenv
MAIL_SCHEME=smtp
MAIL_URL='smtp://smtp.protonmail.ch:587?require_tls=true&timeout=30'
MAIL_USERNAME='<SMTP token address>'
MAIL_PASSWORD='<SMTP token password>'
```

Use the common Compose alone, bootstrap below, then skip Bridge initialization
and trust setup. Keep peer and hostname verification enabled. Remove legacy
verification bypasses and source mounts only after the native replacement passes
isolated acceptance. The 30-second socket timeout is local tuning, not a provider
limit or a total job deadline; verify worker timing in operations.

### Route B: Bridge (when explicitly chosen or direct SMTP is unavailable)

```dotenv
MAIL_SCHEME=smtp
MAIL_URL='smtp://protonmail-bridge:25?require_tls=true&timeout=30'
MAIL_USERNAME='<Bridge SMTP username>'
MAIL_PASSWORD='<Bridge SMTP password>'
```

Add `BRIDGE_IMAGE=shenxn/protonmail-bridge@sha256:<resolved-compatible-digest>`
to Compose's `.env` (or the versioned local image for a reproduced dependency fix).
Merge these additions into the common Compose, without replacing existing maps:

```yaml
services:
  protonmail-bridge:
    image: ${BRIDGE_IMAGE:?set a pinned Bridge image}
    restart: unless-stopped
    volumes:
      - bridge-data:/root
    networks: [ghost_net]
volumes:
  bridge-data:
```

Initialize only a new empty store in step 4. Configure certificate trust in step 5.
The example hostname must match the actual certificate SAN; use an appropriate
Docker network alias and matching URL if necessary. Do not bypass hostname checks.
Both routes require the native URL parsing and TLS support verified in operations;
unknown mailer versions follow its source-inspection gate before startup.

Handle special characters according to Docker Compose env-file parsing. Prefer
single-quoted literal passwords when representable; do not source these files as
shell scripts. Validate a secret containing `$` without logging it or expanding it.

Common `compose.yml` below contains only the proxy. Route B merges in Bridge.
Do not add application-source bind mounts:

```yaml
services:
  newsletter-proxy:
    image: ${PROXY_IMAGE:?set a pinned proxy image}
    restart: unless-stopped
    env_file: [newsletter-proxy.env]
    expose: ["8080"]
    volumes:
      - proxy-data:/data
    networks: [ghost_net]
volumes:
  proxy-data:
networks:
  ghost_net:
    external: true
    name: ${GHOST_NETWORK:?set the existing network}
```

Retain the proxy's network link to Ghost and the reverse proxy. Do not start
services until bootstrap is complete.

## 3. Bootstrap without starting an incomplete application

Pull the selected images, then extract configuration from a **stopped** temporary
container; this does not need Compose, credentials, mounts, a worker, or migrations:

```bash
# PROXY_IMAGE is the resolved pinned value, set separately in this shell.
docker pull "$PROXY_IMAGE"
bootstrap_id=$(docker create "$PROXY_IMAGE")
docker cp "$bootstrap_id:/var/www/html/config/mail.php" ./mail.php.orig
docker cp "$bootstrap_id:/var/www/html/composer.lock" ./composer.lock.reference
docker rm "$bootstrap_id"
```

Use a unique temporary container and remove only the recorded ID on failure.
On reruns extract into a new version-specific staging directory; do not overwrite
an earlier backup. Inspect the extracted files to confirm native MAIL_URL and locked dependency support.

Record the target platform, repository digest, OCI revision label (or “missing”),
and installed component versions together. Inspect the pulled image with
`docker image inspect --format '{{.Os}}/{{.Architecture}} {{json .RepoDigests}} {{index .Config.Labels "org.opencontainers.image.revision"}}' "$PROXY_IMAGE"`.
Read installed PHP, Laravel, Symfony Mailer and SQLite versions inside that digest.
Record Ghost/Node and Bridge package/runtime versions for the selected route.

Generate APP_KEY with the upstream Laravel command before first boot, bypassing
the normal process manager; write only to a private file:

```bash
docker run --rm --network none --entrypoint php "$PROXY_IMAGE" artisan key:generate --show --no-ansi > app-key.private
openssl rand -hex 24 > mailgun-key.private
```

Check command success and key format privately before transferring values to the
env file; remove temporary files afterward. Retain the existing APP_KEY for repairs
and upgrades. Do not use a transient container's .env as persistent key storage.

The locked runtime's `MAIL_URL` parser passes `require_tls=true` to Symfony and
`timeout=30` to the SMTP socket. No mail.php patch or bind mount is needed. Verify
actual transport settings using [operations](operations.md#concrete-checks-for-the-inspected-source).
Validate Compose using `docker compose config --quiet`; do not print the rendered
configuration, which contains secrets. Before production cutover, confirm the
route fails closed when STARTTLS is unavailable in an isolated test.

## 4. Initialize Bridge once

On a new empty volume, run initialization before starting the resident service:

```bash
docker compose run --rm --no-deps protonmail-bridge init
```

Use `login`, complete CAPTCHA/2FA interactively, then `info` and `exit`. Store
SMTP Settings privately; the username may differ from the account login address.
Use a persistent PTY for remote interaction without recording password input.
Fill the proxy env file with Bridge's SMTP credentials, not the Proton password.
Then start Bridge and check the sanitized startup logs and SMTP reachability:

```bash
docker compose up -d protonmail-bridge
```

For existing volumes, do not blindly rerun `init`: the upstream entrypoint
initializes GPG/pass each time. Stop the resident service, check for other owners
of the volume, and use the selected image's Bridge CLI directly for re-login
with `docker compose run --rm --no-deps --entrypoint /usr/bin/protonmail-bridge protonmail-bridge --cli`
for the tested `3.19.0-1` package. See operations for locks.

## 5. TLS options

Direct SMTP uses normal public certificate validation. For Bridge, prefer a
privately exported certificate verified locally against Bridge's fingerprint.
Mount the trust material into each client and configure the exact runtime's
supported CA options. Node may use `NODE_EXTRA_CA_CERTS` loaded on process start;
PHP's OpenSSL CA configuration can supply trust without disabling verification.
Check hostname/SAN matching against `protonmail-bridge`: adding a CA alone does
not fix a hostname mismatch. Revalidate after Bridge updates or certificate rotation.

On the tested Bridge digest the offline export contained only IP `127.0.0.1`.
A Docker alias resolves to a container address and cannot match that IP SAN.
Use an isolated named volume mounted at `/root`, preserving the same Bridge
profile, GPG private key and `pass` store across CLI runs. Record the effective
HOME, XDG config/data paths, GNUPGHOME, password-store directory and mounts.
Same-volume import and fresh-process export preserved the SAN and fingerprint
on the tested digest. Require a separate live SMTP check after account login.

1. Stop the resident Bridge. Mount separate private directories at `/import`
   (read-only certificate and matching private key) and `/export` (writable) on
   the one-off CLI from step 4. Keep the same `/root` volume and user. Use `cert
   export` to a fresh subdirectory of `/export` to capture the initial certificate.
2. Run `cert import`, supplying the certificate path, then its private key path
   when prompted. Exit and start a fresh Bridge process on that volume. Run `cert
   export` again into a second empty directory after restart. Keep exports private.
3. Run `openssl x509 -in "$cert" -noout -sha256 -fingerprint -dates -ext subjectAltName`
   on the intended certificate and fresh export. Require equal fingerprints,
   current validity and the exact DNS/IP SAN used by the client. Require a
   successful same-volume restart and export before cutover.
4. Start the resident Bridge. Mount the verified CA/trust bundle in the proxy,
   recreate the PHP worker and use its configured Symfony transport for one
   authorized send. Require verified STARTTLS, hostname validation, correlated
   SMTP handoff and queue clearance as in operations. For Ghost direct SMTP,
   recreate Node with its trust material and repeat through Ghost's actual mail
   transport. During rotation update every client's trust before activating the
   new chain, repeat restart/export and client checks, then retire obsolete trust.

Use the selected runtime's documented CA loading, retain peer/name verification,
and prove trust with the actual client. Do not set verify_peer=false or
rejectUnauthorized=false. If the certificate does not match any reachable name,
or the client cannot trust it through its supported configuration, stop the Bridge
route and report the incompatibility. A successful unverified connection is not
acceptance. Do not silently switch an explicitly requested Bridge route.

## 6. Start proxy

1. On a clean isolated project, complete the private key bootstrap above. The
   tested `--entrypoint php ... artisan` invocation bypasses the image supervisor
   and bundled worker and exits when Artisan finishes. Use this entry for one-off
   maintenance with the normal service stopped. A Compose `command` override
   alone leaves the image entrypoint active. A separate running worker must also
   be stopped before touching an existing queue.
   For an isolated rollback rehearsal that needs HTTP without consumers, inspect
   the image supervisor configuration and stage a private copy with the queue
   entry omitted. Verify the process list before submitting any synthetic jobs.
2. On the prepared writable database run `docker compose run --rm --no-deps --entrypoint php newsletter-proxy artisan migrate --force`, then repeat with
   `artisan migrate:status`. Require all target migrations to be `Ran`. For a new
   SQLite volume prepare the configured database file and permissions using the
   inspected image's bootstrap requirements. Preserve existing databases.
3. Start `docker compose up -d newsletter-proxy`. Require HTTPS `/up` = 200,
   all migrations still applied, and a stable `queue:work` process across repeated
   samples with no restart loop.
4. Complete the private registration and API authentication checks below. Then
   submit one authorized proxy test and correlate the unique subject, queue
   records, SMTP event and capture. Check real Proton receipt separately and
   run the native Ghost preview gate before enabling a live newsletter path.
   [Runtime and queue checks](operations.md#concrete-checks-for-the-inspected-source)

## 7. Origin, DNS and initial admin

Provision a dedicated DNS name with valid HTTPS. Example for an existing Caddy
installation on the same Docker network:

```caddyfile
mg.example.com {
    reverse_proxy newsletter-proxy:8080
}
```

Keep existing DNS-01 settings if required; do not assume custom snippet imports
or Cloudflare modules exist. Validate Caddy configuration before reload. Preserve
forwarded scheme/client headers. Scope DNS changes to the new host and record
previous values for rollback; leave the domain's mail records unchanged.

Before general access, restrict admin routes to the operator, create the first
admin through upstream's initial registration, then apply the registration
checks in operations before removing the access restriction.
Supply name, email, password and matching `password_confirmation` privately.
Use a generated password of at least 16 characters with uppercase and lowercase
letters, digits and symbols. Inspect the target's production `Password::defaults`
and registration action for minimum length and compromised-password checks.
Confirm that repeat registration is blocked and the initial user can log in.
For both message POST and event GET require 401
with missing credentials, incorrect password and incorrect username before
testing the valid credentials. Keep fixture traffic confined to the private sink.
Use /up for unauthenticated liveness. Do not use broad raw User::create examples.
If restricting routes to /v3, also allow required health/admin routes privately
and provider webhooks when that backend is enabled.

Verify HTTPS /up, authenticated proxy API access from Ghost, queue processing,
and receipt of one authorized proxy test before changing Ghost.

## 8. Configure and cut over Ghost

Test the selected Ghost and proxy digests together in isolation before changing
production. The tested Ghost 6.78.0 sends `h:Message-Id` in a native preview and
the tested proxy digest failed to build that MIME header. A successful simple
proxy POST and a native preview HTTP `204` can both precede a failed handoff.
Hold cutover until a compatible release passes the native preview and receipt
checks. [Runtime evidence](upstream.md#vps-runtime-verification-on-2026-11-19)

Create a private `ghost-newsletter.env` beside the existing Ghost Compose file:

```dotenv
bulkEmail__mailgun__baseUrl=https://mg.example.com/
bulkEmail__mailgun__apiKey=<same-shared-secret>
bulkEmail__mailgun__domain=example.com
```

Append only `ghost-newsletter.env` to the existing Ghost service's `env_file` list;
preserve existing entries and all transactional `mail` settings. Remove conflicting
**bulkEmail** keys from `environment` (which overrides env_file), and reconcile
JSON/Admin UI bulk configuration. A project `.env` only supplies interpolation by
default and does not inject arbitrary variables. Run `docker compose config --quiet`
in the Ghost stack, then recreate only Ghost using its inspected service name.
Verify effective bulk configuration and a native Ghost test per operations.

### Reconcile config precedence and verify native preview

Use one complete source for all three `bulkEmail.mailgun` fields. For the env
example, save a private rollback copy, inventory Ghost JSON, Compose overrides,
and persisted newsletter Mailgun settings in Admin, and clear conflicting values.

**Isolated precedence test (origins A and B, each routed to a private capture sink):**

1. Configure the full env triple for origin A and record a baseline native draft preview.
2. Set the supported Admin fields to distinct origin B values, keeping both credential sets local.
3. Verify the loaded config with the redacted exact-match probe in operations, send one new tagged preview, and verify the origin, domain path, and credential match at the receiving endpoint.
4. Recreate the isolated Ghost with the env block removed and repeat against the complete Admin configuration.
   - The Admin API may return a masked key; compare the request's auth at B privately and treat it only as routing evidence if the backend rejects it.
   - If the UI cannot set a custom origin, verify domain and key at the controlled endpoint and block requests to public endpoints.
5. Restore the intended single authoritative source, repeat with a fresh marker, and record the actual origin, domain, and key match for each case.

**Native preview evidence checklist:**

- Record the draft, unique subject marker, authorized test recipient, and time window privately.
- Capture the Admin API status, correlated proxy request and event, queue baseline and final pending/reserved/failed counts, and exactly one matching captured message.
- Require handoff, job clearance, and no unexplained failure or backlog growth; reconcile ambiguous requests before sending again.
- Verify inbox receipt independently with the authorized recipient.

## 9. Transactional SMTP, only when independently in scope

Do not add this file for a newsletter-only deployment, repair or upgrade. If the
user requests transactional setup or the fault concerns it, use a separate private
`ghost-transactional.env`. Common settings:

```dotenv
mail__transport=SMTP
mail__options__secure=false
mail__options__requireTLS=true
mail__from=mail@example.com
```

Append exactly one route block:

```dotenv
# Direct SMTP
mail__options__host=smtp.protonmail.ch
mail__options__port=587
mail__options__auth__user='<SMTP token address>'
mail__options__auth__pass='<SMTP token password>'
```

```dotenv
# Bridge
mail__options__host=protonmail-bridge
mail__options__port=25
mail__options__auth__user='<Bridge SMTP username>'
mail__options__auth__pass='<Bridge SMTP password>'
```

For Bridge, configure trust and a matching hostname in step 5. Keep certificate
verification enabled on both routes. Confirm the actual Ghost/Nodemailer version
honors requireTLS. Append this file separately to Ghost's env_file, reconcile only
conflicting transactional keys, validate Compose quietly and recreate only Ghost.
Verify the actual loaded transport and receipt of a real authorized login email.
