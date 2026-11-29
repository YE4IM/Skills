---
name: ghost-newsletter-proton
description: >-
  Deploy, repair, or upgrade a Mailgun-compatible proxy for self-hosted Ghost
  newsletters sent through Proton Mail, using direct SMTP tokens where available
  or headless Proton Bridge. Diagnose Bridge locks, SMTP certificate failures,
  and Ghost ESOCKET errors. Not for Ghost(Pro) hosting or unrelated Proton setup.
---

# Ghost newsletters through Proton

Ghost's native newsletter pipeline uses the Mailgun API. Transactional mail has its own SMTP configuration. Use a compatible proxy for newsletters. Change transactional SMTP only when the user requested it or the reported fault implicates it. This is a community integration, not an official Ghost backend. The Bridge container is unofficial.

## Read one document for the task

- **New deployment:** [deployment](references/deployment.md), then the [acceptance scope](references/operations.md#acceptance-scope).
- **Repair:** start at the [failure map](references/operations.md#failure-map). Change only the failing layer. Do not repeat initialization or replace working credentials.
- **Upgrade:** read [backup and rollback](references/operations.md#back-up-before-edits-or-upgrades) first. Replace legacy patches with verified native configuration in isolation before removing their mounts. Never mount old source over a new release.
- **Provider choice or compatibility:** use the [recheck triggers](references/upstream.md#recheck-during-deployment). Dated source and VPS notes later in that file are evidence for those revisions, not the procedure for the image you selected.

Prefer the existing compatible proxy and network. The reference projects are `eznix86/mailgun-proxy-for-ghost` and `shenxn/protonmail-bridge-docker`. Switching projects requires checking their API, queue, TLS, persistence, authentication, and event contracts.

## Decisions

- Use the selected upstream release's documented interfaces and verified dependency configuration. Do not rewrite application source, patch health checks, disable certificate verification, or invent environment switches to make a check pass. If that release cannot meet a requirement, report the incompatibility and select a compatible release or route inside the user's scope. Preserve existing changes until a tested replacement is ready.
- For a new send-only setup, prefer direct SMTP when the account can issue a token. Use Bridge only when the user chose it or direct SMTP is unavailable. Confirm the authorized sender and the account's current DNS and volume limits before a campaign. There is no universal safe subscriber threshold in this skill.
- Proton states that Mail is not designed for bulk mailing. Token eligibility and a small successful test do not establish newsletter suitability. If official vendor support is required, explain the conflict and propose Ghost's Mailgun route. Do not silently migrate the user's service. Sources: [authority and limits](references/upstream.md#source-authority-and-limits).
- Inventory the live stack before mutation: Ghost version, Compose names, networks, reverse proxy, active mail configuration, jobs, and image digests. Read secrets locally and do not print them. Back up affected configuration and persistent data, and prepare a rollback target, before changing Ghost or exposing the proxy.
- Pin image digests. Do not call a version tested until this deployment's acceptance checks pass. Record platform, component versions, image digests, configuration hashes, private evidence locations, and the rollback location. Omit secrets.
- Validate with one authorized test recipient. Do not send a production campaign as a validation step. Newsletter acceptance is proxy authentication, queue processing, correlated event polling, and a received Ghost native test. Run [scripts/check_acceptance.py](scripts/check_acceptance.py) for `queued` and read-only `poll` as documented in [operations](references/operations.md#acceptance-use-an-authorized-test-recipient). A running container or `/up` response is not acceptance. If a required external check cannot run, state that limitation.
