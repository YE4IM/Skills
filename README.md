**English** | [中文](README.zh-CN.md)

# Skills

A small collection of agent skills for recurring workflows. Each skill is a folder with a `SKILL.md` (and optional scripts or references) that an agent can follow end to end.

## Skills

| Skill | What it does |
| --- | --- |
| [cursor-cloud-agents-purge](cursor-cloud-agents-purge/) | Permanently delete Cursor cloud agent conversations via the Cloud Agents API (all, archived-only, or a selected subset). Backs up first; deletion is irreversible. |
| [ghost-newsletter-proton](ghost-newsletter-proton/) | Deploy, repair, or upgrade a Mailgun-compatible proxy so self-hosted Ghost newsletters can send through Proton Mail (SMTP token or headless Bridge). |
| [website-macos-icon](website-macos-icon/) | Download official website favicons or brand icons, or package a chosen image into a macOS ICNS for Finder and the Dock. |

## Layout

```text
Skills/
├── cursor-cloud-agents-purge/
│   └── SKILL.md
├── ghost-newsletter-proton/
│   ├── SKILL.md
│   ├── references/
│   └── scripts/
└── website-macos-icon/
    ├── SKILL.md
    ├── agents/
    ├── scripts/
    └── tests/
```

## How to use

1. Open the skill folder you need.
2. Read `SKILL.md` first — it states when to use the skill and the exact steps.
3. Follow linked files under `references/` or `scripts/` only when the skill calls for them.

These skills are written for agent runtimes that load a skill bundle by name and description. You can also follow them manually.

## License

Unless noted otherwise inside a skill folder, contents of this repository are provided as-is for personal and project use.
