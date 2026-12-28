<p align="center">
<a href="https://opc.fish" title="OPC.FISH Project."><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/YE4IM/Readme/main/project/assets/opc-fish-project-signature-dark.svg"><img src="https://raw.githubusercontent.com/YE4IM/Readme/main/project/assets/opc-fish-project-signature.svg" alt="OPC.FISH Project" width="720"></picture></a>
</p>

# Skills

[**English**](./README.md) | [中文](./README-zh-CN.md)

Self-contained agent skills for recurring workflows. Each directory is a `SKILL.md` bundle with OpenAI agent metadata and, where needed, references, scripts, and tests.

[![License: MIT](https://img.shields.io/badge/License-MIT-2563EB?style=flat&labelColor=1F2A37)](./LICENSE)

[Go to Quick Start](#quick-start)

| Skill | Guide | Scope | Included files |
| --- | --- | --- | --- |
| [115-video-organizer](./115-video-organizer/) | [`SKILL.md`](./115-video-organizer/SKILL.md) | Flatten video folders and normalize filenames inside a 115 Pan (`115.com`) subfolder in rate-limited batches, oldest to newest, via `ego-browser` and 115 web APIs. Drive root `cid=0` is blocked, and emptied folders move to the 115 recycle bin only after verifying every moved file in the target root. | `references/`, `scripts/`, `tests/`, `agents/openai.yaml` |
| [cursor-cloud-agents-purge](./cursor-cloud-agents-purge/) | [`SKILL.md`](./cursor-cloud-agents-purge/SKILL.md) | Back up, then permanently delete Cursor cloud agent conversations (`all`, `archived`, or a subset) with a temporary API key. `RUNNING` agents are skipped unless cancellation was already requested. | `agents/openai.yaml` |
| [dufs-deploy](./dufs-deploy/) | [`SKILL.md`](./dufs-deploy/SKILL.md) | Deploy a private-only (password-protected read and write) `dufs` file server on a fresh Ubuntu VPS with Docker Compose and native HTTPS via Let's Encrypt DNS-01 (`acme.sh` + Cloudflare). Anonymous access stays disabled. | `agents/openai.yaml` |
| [ghost-newsletter-proton](./ghost-newsletter-proton/) | [`SKILL.md`](./ghost-newsletter-proton/SKILL.md) | Deploy, repair, or upgrade a Mailgun-compatible proxy so self-hosted Ghost newsletters send through Proton Mail (direct SMTP token or headless Bridge). | `references/`, `scripts/`, `tests/`, `README.md`, `agents/openai.yaml` |
| [static-site-clean-urls](./static-site-clean-urls/) | [`SKILL.md`](./static-site-clean-urls/SKILL.md) | Design, migrate, audit, or cross-check static multi-page HTML sites so `http(s)` uses clean directory URLs without `index.html` while local `file://` previews (including `404.html`) still work. | `references/`, `scripts/`, `tests/`, `agents/openai.yaml` |
| [website-macos-icon](./website-macos-icon/) | [`SKILL.md`](./website-macos-icon/SKILL.md) | Download official favicons or brand marks, or package a file the user already named, into a macOS `.icns` icon for Finder and the Dock. | `scripts/`, `tests/`, `agents/openai.yaml` |

## Contents

- [Overview](#overview)
- [Requirements](#requirements)
- [Installation](#installation)
- [Quick Start](#quick-start)
- [Usage](#usage)
- [Tests](#tests)
- [Changelog](#changelog)
- [License](#license)

## Overview

An agent that loads `SKILL.md` by name and description can run a skill directly. You can also follow the same guide by hand. There is no package to install.

> [!WARNING]
> `115-video-organizer` moves emptied folders and filtered ad/non-video leftovers to the 115 recycle bin only after verifying every moved video in the target root (it never permanently empties the recycle bin). `cursor-cloud-agents-purge` deletes through the API after one backup and one confirmation. That delete cannot be undone. `ghost-newsletter-proton` is an unofficial community integration and does not override Proton Mail's bulk-mailing limits.

## Requirements

Reading the Markdown guides needs no extra tools. Running a skill or its helper scripts needs only the confirmed prerequisites below:

| Skill | Confirmed requirements |
| --- | --- |
| `115-video-organizer` | `ego-browser` with a signed-in 115 Pan (`115.com`) account and Node.js `v18.7+` (`v20+` recommended) to run `scripts/run_all.mjs` and unit tests. |
| `cursor-cloud-agents-purge` | A browser automation tool and a signed-in Cursor account. |
| `dufs-deploy` | A fresh Ubuntu VPS with root SSH access (password known) and an unused TCP port 443; a domain with an A record on Cloudflare DNS; and Cloudflare DNS-01 credentials (`CF_Email` + `CF_Key`, or scoped `CF_Token` with `Zone:Read` + `Zone:DNS:Edit`, or `Zone:DNS:Edit` + `CF_Zone_ID`). |
| `ghost-newsletter-proton` | Python 3 and `curl` 7.76.0+ to run `scripts/check_acceptance.py`. The deployment host needs Docker, self-hosted Ghost, and Proton Mail. |
| `static-site-clean-urls` | Python 3 (stdlib only) to run `scripts/check_static_urls.py` and offline unit tests. Optional Node.js for running minified JS syntax checks and the VM harness. |
| `website-macos-icon` | macOS with Python 3, ImageMagick (`magick`), and `iconutil` to run `scripts/package_icns.py`. SVG input also needs `rsvg-convert`. |

## Installation

No package manager is required. Read the guides on GitHub, or clone the repository and copy or link the skill folders you need into your agent runtime's skills directory:

```bash
git clone https://github.com/YE4IM/Skills.git
cd Skills
```

## Quick Start

1. Pick a skill from the table above and open its `SKILL.md`.
2. Load that folder into an agent runtime that discovers `SKILL.md`, or give the folder to the agent.
3. Ask for a concrete task. These defaults come from each skill's `agents/openai.yaml`:

```text
Use $115-video-organizer to preview and organize video folders and filenames in my 115 Pan directory in safe, rate-limited batches.
Use $cursor-cloud-agents-purge to list my Cursor cloud agents, back up the ones I choose, and permanently delete them.
Use $dufs-deploy to deploy a private password-protected dufs server with Docker Compose and Cloudflare DNS-01 HTTPS on my Ubuntu VPS, and verify all anonymous access is blocked.
Use $ghost-newsletter-proton to inspect my self-hosted Ghost newsletter proxy setup and plan a safe deployment or repair.
Use $static-site-clean-urls to audit or update this static site so http(s) URLs omit index.html while local file:// previews (including 404.html) still work.
Use $website-macos-icon to download the official favicon candidates so I can choose one for a macOS ICNS icon.
```

4. Finish only after that skill's backup, confirmation, or acceptance gate. For `115-video-organizer`, confirm naming and filter rules and preview with `--dry-run` or a small trial batch before running full live batches. A `dufs-deploy` rollout finishes only after external HTTPS, certificate, and authenticated/anonymous permission-matrix checks pass from an external machine. A repair of the Ghost proxy starts at the failure map in [ghost-newsletter-proton/references/operations.md](./ghost-newsletter-proton/references/operations.md). For `static-site-clean-urls`, run `scripts/check_static_urls.py` and verify both `http(s)` and `file://` runtime behavior before finishing. A named icon file or asset URL is packaged without another search of the site.

## Usage

```text
Skills/
├── 115-video-organizer/
│   ├── SKILL.md
│   ├── agents/
│   ├── references/
│   ├── scripts/
│   └── tests/
├── cursor-cloud-agents-purge/
│   ├── SKILL.md
│   └── agents/
├── dufs-deploy/
│   ├── SKILL.md
│   └── agents/
├── ghost-newsletter-proton/
│   ├── README.md
│   ├── SKILL.md
│   ├── agents/
│   ├── references/
│   ├── scripts/
│   └── tests/
├── static-site-clean-urls/
│   ├── SKILL.md
│   ├── agents/
│   ├── references/
│   ├── scripts/
│   └── tests/
└── website-macos-icon/
    ├── SKILL.md
    ├── agents/
    ├── scripts/
    └── tests/
```

- `SKILL.md` holds the trigger description, hard rules, and the decisions for that skill. Long procedures stay in the file that skill points to.
- `agents/openai.yaml` holds the display name, short description, and default prompt.
- Open `references/`, `scripts/`, and `tests/` when `SKILL.md` points there, or when you change a helper script.
- Packaging notes for `ghost-newsletter-proton` are in [ghost-newsletter-proton/README.md](./ghost-newsletter-proton/README.md). Run the test commands below from the repository root.

## Tests

```bash
node --test 115-video-organizer/tests
python3 -m unittest discover -s ghost-newsletter-proton/tests -v
python3 -m unittest discover -s static-site-clean-urls/tests -v
python3 -m unittest discover -s website-macos-icon/tests -v
```

- `115-video-organizer/tests` has 164 offline tests covering filename parsing, collision planning, CLI validation, mocked 115 API batches, and mocked `ego-browser` orchestration. They do not need a live 115 account or network.
- `ghost-newsletter-proton/tests` has 7 offline tests for `scripts/check_acceptance.py`. They do not need Docker or a network.
- `static-site-clean-urls/tests` has 12 offline tests for `scripts/check_static_urls.py`. They cover inline and external adapters, clean URL rules, `404.html` handling, case mismatches, `canonical`/`og:url`/`sitemap.xml`, `--static-only`, and `--json` output.
- `website-macos-icon/tests` has 10 macOS packaging tests for `scripts/package_icns.py`. A sandboxed terminal can make `iconutil` report `Invalid Iconset`. Run outside the sandbox when that happens, as [website-macos-icon/SKILL.md](./website-macos-icon/SKILL.md) describes.
- `cursor-cloud-agents-purge` and `dufs-deploy` are documentation only and have no test suites.

## Changelog

See [CHANGELOG.md](./CHANGELOG.md) for unreleased repository changes.

## License

[MIT License](./LICENSE).
