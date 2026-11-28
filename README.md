<p align="center">
<a href="https://opc.fish" title="OPC.FISH Project."><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/YE4IM/readme/main/project/assets/opc-fish-project-signature-dark.svg"><img src="https://raw.githubusercontent.com/YE4IM/readme/main/project/assets/opc-fish-project-signature.svg" alt="OPC.FISH Project" width="720"></picture></a>
</p>

# Skills

[**English**](./README.md) | [中文](./README-zh-CN.md)

Self-contained agent skills for recurring workflows, each packaged with a `SKILL.md` guide, OpenAI agent metadata, and optional references, scripts, and tests.

[![License: MIT](https://img.shields.io/badge/License-MIT-2563EB?style=flat&labelColor=1F2A37)](./LICENSE)

[Go to Quick Start](#quick-start)

## Overview

Each top-level folder is a standalone skill bundle that an agent can load by name and description, or that you can follow manually. No package installation is required.

| Skill | Guide | Scope | Included files |
| --- | --- | --- | --- |
| [cursor-cloud-agents-purge](./cursor-cloud-agents-purge/) | [`SKILL.md`](./cursor-cloud-agents-purge/SKILL.md) | Back up and permanently delete Cursor cloud agent conversations (`all`, `archived`, or a subset) via the Cloud Agents API using an ephemeral key. | `agents/openai.yaml` |
| [ghost-newsletter-proton](./ghost-newsletter-proton/) | [`SKILL.md`](./ghost-newsletter-proton/SKILL.md) | Deploy, repair, or upgrade a Mailgun-compatible proxy for self-hosted Ghost newsletters sent through Proton Mail (direct SMTP tokens or headless Bridge). | `references/`, `scripts/`, `tests/`, `README.md`, `agents/openai.yaml` |
| [website-macos-icon](./website-macos-icon/) | [`SKILL.md`](./website-macos-icon/SKILL.md) | Download official website favicons or brand marks and package a chosen icon into a validated macOS `.icns` bundle for Finder and the Dock. | `scripts/`, `tests/`, `agents/openai.yaml` |

> [!WARNING]
> `cursor-cloud-agents-purge` performs irreversible API deletions (after backup and a single user confirmation). `ghost-newsletter-proton` is an unofficial community integration and does not override Proton Mail's bulk-mailing limits.

## Requirements

Reading the Markdown guides requires no dependencies. Running a skill's bundled helper scripts requires only the tools listed for that skill:

| Skill | Confirmed requirements |
| --- | --- |
| `cursor-cloud-agents-purge` | Browser automation tool and a signed-in Cursor account. |
| `ghost-newsletter-proton` | Python 3 and `curl` 7.76.0+ for `scripts/check_acceptance.py`; Docker, self-hosted Ghost, and Proton Mail on the target deployment host. |
| `website-macos-icon` | macOS with Python 3, ImageMagick (`magick`), `iconutil`, and `rsvg-convert` (for SVG input) for `scripts/package_icns.py`. |

## Installation

No package manager installation is needed. Browse the guides directly on GitHub, or clone the repository and copy or link the skill folders you need into your agent runtime's skills directory:

```bash
git clone https://github.com/YE4IM/Skills.git
cd Skills
```

## Quick Start

1. Choose a skill from the table in [Overview](#overview) and read its `SKILL.md`.
2. Load the skill folder into an agent runtime that discovers `SKILL.md` bundles, or share the folder with your agent.
3. Invoke the skill with a concrete task (for example, using one of the default prompts defined in `agents/openai.yaml`):
   - `Use $website-macos-icon to download the official favicon candidates so I can choose one for a macOS ICNS icon.`
   - `Use $ghost-newsletter-proton to inspect my self-hosted Ghost newsletter proxy setup and plan a safe deployment or repair.`
   - `Use $cursor-cloud-agents-purge to list my Cursor cloud agents, back up the ones I choose, and permanently delete them.`
4. Follow the backup, confirmation, and verification gates specified in that skill's `SKILL.md`.

## Usage

```text
Skills/
├── cursor-cloud-agents-purge/
│   ├── SKILL.md
│   └── agents/
├── ghost-newsletter-proton/
│   ├── README.md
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

- `SKILL.md` defines the frontmatter trigger description, hard rules, workflow steps, and finish criteria.
- `agents/openai.yaml` provides the display name, short description, and default prompt for runtimes that read it.
- `references/`, `scripts/`, and `tests/` are loaded only when referenced by `SKILL.md` or when maintaining the helper scripts.
- Maintainer packaging notes for `ghost-newsletter-proton` are in [ghost-newsletter-proton/README.md](./ghost-newsletter-proton/README.md).

## Tests

Run the helper script regression suites from the repository root:

```bash
python3 -m unittest discover -s ghost-newsletter-proton/tests -v
python3 -m unittest discover -s website-macos-icon/tests -v
```

- `ghost-newsletter-proton/tests` runs 7 offline unit tests for `scripts/check_acceptance.py` (no Docker or network required).
- `website-macos-icon/tests` runs 10 macOS packaging tests for `scripts/package_icns.py`. Sandboxed terminals can cause `iconutil` to report `Invalid Iconset`; run outside the sandbox when needed, as noted in [website-macos-icon/SKILL.md](./website-macos-icon/SKILL.md).
- `cursor-cloud-agents-purge` is documentation-only and has no test suite.

## License

MIT License. See [LICENSE](./LICENSE).
