---
name: ghost-newsletter-proton
description: >-
  Deploy, repair, or upgrade a Mailgun-compatible proxy for self-hosted Ghost
  newsletters sent through Proton Mail, using direct SMTP tokens where available
  or headless Proton Bridge. Diagnose Bridge locks, SMTP certificate failures,
  and Ghost ESOCKET errors. Not for Ghost(Pro) hosting or unrelated Proton setup.
---

# Ghost newsletters through Proton

Ghost's native newsletter pipeline uses the Mailgun API; transactional mail has
its own SMTP configuration. Use a compatible proxy for newsletters. Modify
transactional SMTP only when requested or implicated in the reported fault;
otherwise preserve its configuration and credentials. This is a community integration, not an officially
supported alternative Ghost backend. The Bridge container is also unofficial.

## Upstream compliance gate

Use the selected upstream release's documented interfaces and verified dependency
configuration. Do not rewrite application source, patch health checks, disable
certificate verification, or invent environment switches to make a check pass.
If the installed release cannot meet a requirement through supported configuration,
report the incompatibility and select a compatible upstream release or route within
the user's scope. Preserve existing changes until a tested replacement is ready.
Run a native draft preview in isolation before cutover. Confirm the proxy worker
can process the exact payload Ghost sends, including `h:Message-Id` where present.
See the [Ghost 6.78.0 runtime finding](references/upstream.md#vps-runtime-verification-on-2026-11-19).

Ghost officially supports Mailgun for native bulk delivery; this proxy provides a
community compatibility contract only. Proton states that Mail is not designed
for bulk mailing. SMTP-token eligibility does not establish newsletter suitability.
For production Proton campaigns, establish account-specific suitability with current
provider guidance/support before proceeding; never infer it from a small successful
test or an invented list-size threshold. If all-vendor official support is required,
this integration cannot satisfy it: explain the conflict and propose Ghost's
supported Mailgun route without silently migrating the user's service. See
[source authority and limits](references/upstream.md).

## Choose the work before changing anything

- **New deployment:** read [deployment](references/deployment.md), then
  [verification and operations](references/operations.md).
- **Repair:** inspect the existing services and effective configuration; read
  the symptom in [operations](references/operations.md). Change only the failing
  layer; do not repeat initialization or replace working credentials.
- **Upgrade:** read the backup and rollback sections in operations first. Replace
  legacy patches with verified native configuration in isolation before removing
  their mounts; never mount old source over a new release.
- **Provider choice or uncertain compatibility:** consult
  [upstream evidence](references/upstream.md). Recheck current manuals and the
  selected versions using its recheck triggers; historical observations are not guarantees.

Prefer the existing compatible proxy and network configuration. The reference
projects are `eznix86/mailgun-proxy-for-ghost` and
`shenxn/protonmail-bridge-docker`; switching projects requires checking their API,
queue, TLS, persistence, authentication, and event contracts.

## Preflight decisions

1. Inventory Ghost version, Compose service names, networks, reverse proxy,
   active mail configuration, existing jobs, and current image digests. Read
   secrets locally without printing them. Preserve the current working mail path.
2. Check the account's actual SMTP-token and Bridge entitlements. Proton's
   current SMTP manual includes paid Mail plans with custom domain addresses;
   the former business-only assumption is obsolete. Prefer direct SMTP for a
   new send-only setup if available, unless the user explicitly chose Bridge.
3. Confirm the authorized sender and Proton domain DNS instructions. Assess
   sending volume against current account limits and acceptable-use terms.
   There is no verified universal safe subscriber threshold or daily quota here.
4. Select pinned image digests and supported CPU architecture. Record image,
   source revision where known, Bridge runtime version, configuration hashes, check date,
   and acceptance results locally without secrets. Do not call new versions tested
   until they have passed the deployment's own acceptance checks.
5. Back up affected configuration and persistent data before mutation. Prepare a
   rollback target before modifying Ghost or exposing the proxy.

## Required invariants

- Proxy owns a dedicated HTTPS origin root, never a sub-path. Ghost reaches its
  `/v3/...` endpoints; Basic username is `api`, password matches `MAILGUN_API_KEY`.
- Ghost and SMTP clients share the necessary Docker networks. The reverse proxy
  reaches the proxy on its actual internal port; no Bridge host ports are needed.
- Create configuration files before bind-mounting them. Keep upstream application
  files intact. Generate APP_KEY before first proxy startup and retain it.
- Ghost `.env` variables must be explicitly injected via Compose `env_file` or
  `environment`. Choose one authoritative bulkEmail configuration source and
  verify the effective values without disclosing keys or passwords.
- Require TLS and certificate/hostname verification for SMTP. For Bridge, use
  validated certificate trust and a matching hostname; if the selected runtime
  cannot support that route, stop that route rather than bypass verification.
- Bridge account data is in a persistent volume; application env files still hold
  SMTP secrets in plaintext. Protect both and their backups. Avoid command-line
  passwords, transcript capture, full configuration dumps, and public admin signup.
- A running container or `/up` response does not prove the worker or delivery works.
  Separate API acceptance, SMTP handoff, and confirmed recipient receipt.
- Send only to the authorized test recipient during validation. Reserve each
  [acceptance run directory](references/operations.md#acceptance-use-an-authorized-test-recipient)
  for one POST attempt and keep the original evidence for read-only reconciliation.
  Investigate ambiguous outcomes before any new attempt.

## Finish criteria

Apply the scope-specific [acceptance matrix](references/operations.md#acceptance-scope).
Newsletter deployment requires proxy authentication, queue processing, correlated
event polling, and a received Ghost native test. Use
[scripts/check_acceptance.py](scripts/check_acceptance.py) (`<skill-dir>/scripts/check_acceptance.py`)
from the private acceptance run directory to verify API queuing (`queued`) and perform
read-only event correlation (`poll`) as documented in
[operations](references/operations.md#acceptance-use-an-authorized-test-recipient).
Test a real Ghost login email only when transactional mail is in scope. Check a
Ghost-rewritten link if click analytics matter. Report versions, changes, evidence,
analytics limits, remaining failures, and the rollback location. If a required external
check cannot run, state that limitation rather than claim end-to-end success. Do not
send a production campaign as a validation step.

For each run, record the platform, component versions, image digests,
verification results, private evidence locations and rollback location.
