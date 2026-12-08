# Changelog

[**English**](./CHANGELOG.md) | [中文](./CHANGELOG-zh-CN.md)

## Unreleased

Initial collection of four self-contained agent skills with bilingual repository documentation, OpenAI agent metadata, helper scripts, and unit tests.

### Added

- `cursor-cloud-agents-purge` skill (`SKILL.md` and `agents/openai.yaml`) to back up and permanently delete Cursor cloud agent conversations using a temporary API key.
- `dufs-deploy` skill (`SKILL.md` and `agents/openai.yaml`) to deploy a private-only, password-protected `dufs` file server on a fresh Ubuntu VPS with Docker Compose and Let's Encrypt DNS-01 HTTPS (`acme.sh` and Cloudflare).
- `ghost-newsletter-proton` skill (`SKILL.md`, `README.md`, `references/`, `scripts/check_acceptance.py`, 7 offline unit tests in `tests/test_check_acceptance.py`, and `agents/openai.yaml`) to deploy, repair, or upgrade a Mailgun-compatible proxy for self-hosted Ghost newsletters via Proton Mail.
- `website-macos-icon` skill (`SKILL.md`, `scripts/package_icns.py`, 10 macOS packaging tests in `tests/test_package_icns.py`, and `agents/openai.yaml`) to download official website favicons or brand marks and package macOS `.icns` icons.
- Bilingual repository documentation (`README.md` and `README-zh-CN.md`) and MIT `LICENSE`.
