# Changelog

[**English**](./CHANGELOG.md) | [中文](./CHANGELOG-zh-CN.md)

## Unreleased

Initial collection of six self-contained agent skills with bilingual repository documentation, OpenAI agent metadata, helper scripts, and unit tests.

### Added

- `115-video-organizer` skill (`SKILL.md`, `references/115-api-and-rules.md`, `scripts/parse_lib.mjs`, `scripts/run_batch.js`, `scripts/run_all.mjs`, 164 offline tests in `tests/`, and `agents/openai.yaml`) to safely flatten video folders and normalize filenames in a 115 Pan (`115.com`) subfolder in rate-limited batches via `ego-browser`.
- `cursor-cloud-agents-purge` skill (`SKILL.md` and `agents/openai.yaml`) to back up and permanently delete Cursor cloud agent conversations using a temporary API key.
- `dufs-deploy` skill (`SKILL.md` and `agents/openai.yaml`) to deploy a private-only, password-protected `dufs` file server on a fresh Ubuntu VPS with Docker Compose and Let's Encrypt DNS-01 HTTPS (`acme.sh` and Cloudflare).
- `ghost-newsletter-proton` skill (`SKILL.md`, `README.md`, `references/`, `scripts/check_acceptance.py`, 7 offline unit tests in `tests/test_check_acceptance.py`, and `agents/openai.yaml`) to deploy, repair, or upgrade a Mailgun-compatible proxy for self-hosted Ghost newsletters via Proton Mail.
- `static-site-clean-urls` skill (`SKILL.md`, `references/runtime-adapters.md`, `scripts/check_static_urls.py`, 12 offline unit tests in `tests/test_check_static_urls.py`, and `agents/openai.yaml`) to audit or update static multi-page HTML sites for clean `http(s)` directory URLs without `index.html` and full local `file://` preview support (including `404.html`).
- `website-macos-icon` skill (`SKILL.md`, `scripts/package_icns.py`, 10 macOS packaging tests in `tests/test_package_icns.py`, and `agents/openai.yaml`) to download official website favicons or brand marks and package macOS `.icns` icons.
- Bilingual repository documentation (`README.md` and `README-zh-CN.md`) and MIT `LICENSE`.
