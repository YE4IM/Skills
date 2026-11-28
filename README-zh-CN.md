<p align="center">
<a href="https://opc.fish" title="OPC.FISH Project."><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/YE4IM/readme/main/project/assets/opc-fish-project-signature-dark.svg"><img src="https://raw.githubusercontent.com/YE4IM/readme/main/project/assets/opc-fish-project-signature.svg" alt="OPC.FISH 项目署名" width="720"></picture></a>
</p>

# Skills

[English](./README.md) | [**中文**](./README-zh-CN.md)

面向重复工作流的独立 Agent Skill 合集，每个目录包含 `SKILL.md` 指南、OpenAI Agent 元数据，以及可选的参考文档、脚本与测试。

[![License: MIT](https://img.shields.io/badge/License-MIT-2563EB?style=flat&labelColor=1F2A37)](./LICENSE)

[跳转到快速开始](#快速开始)

## 概述

每个顶层目录都是一个独立的 Skill 包：支持按名称与描述加载 `SKILL.md` 的 Agent 可直接调用，也可以人工按步骤阅读执行。无需通过包管理器安装。

| Skill | 指南 | 适用范围 | 包含文件 |
| --- | --- | --- | --- |
| [cursor-cloud-agents-purge](./cursor-cloud-agents-purge/) | [`SKILL.md`](./cursor-cloud-agents-purge/SKILL.md) | 使用临时 API Key，通过 Cloud Agents API 备份并永久删除 Cursor 云端 Agent 对话（全部、仅已归档或指定子集）。 | `agents/openai.yaml` |
| [ghost-newsletter-proton](./ghost-newsletter-proton/) | [`SKILL.md`](./ghost-newsletter-proton/SKILL.md) | 部署、修复或升级 Mailgun 兼容代理，使自建 Ghost 的 Newsletter 经 Proton Mail 发送（直连 SMTP Token 或无头 Bridge）。 | `references/`、`scripts/`、`tests/`、`README.md`、`agents/openai.yaml` |
| [website-macos-icon](./website-macos-icon/) | [`SKILL.md`](./website-macos-icon/SKILL.md) | 下载官网 favicon 或品牌图标，并将选定图标打包校验为适用于 Finder 与 Dock 的 macOS `.icns` 图标。 | `scripts/`、`tests/`、`agents/openai.yaml` |

> [!WARNING]
> `cursor-cloud-agents-purge` 执行的 API 删除不可撤销（操作前会先备份并向用户确认一次）。`ghost-newsletter-proton` 属于非官方社区集成，不能替代或绕过 Proton Mail 的群发限制。

## 环境要求

仅阅读 Markdown 指南无额外依赖；如需运行各 Skill 内置的辅助脚本，需满足对应目录已证实的工具要求：

| Skill | 已证实的要求 |
| --- | --- |
| `cursor-cloud-agents-purge` | 支持浏览器自动化工具，并已登录 Cursor 账号。 |
| `ghost-newsletter-proton` | 运行 `scripts/check_acceptance.py` 需 Python 3 与 `curl` 7.76.0+；目标部署主机需 Docker、自建 Ghost 与 Proton Mail。 |
| `website-macos-icon` | 运行 `scripts/package_icns.py` 需 macOS、Python 3、ImageMagick（`magick`）、`iconutil`，处理 SVG 时还需 `rsvg-convert`。 |

## 安装

无需包管理器安装。可直接在 GitHub 在线阅读，或克隆本仓库后将所需 Skill 目录复制或软链接到你的 Agent 运行时技能目录：

```bash
git clone https://github.com/YE4IM/Skills.git
cd Skills
```

## 快速开始

1. 在[概述](#概述)的表格中选择需要的 Skill，打开对应的 `SKILL.md`。
2. 将该 Skill 目录加载到支持 `SKILL.md` 发现的 Agent 运行时，或直接把目录提供给 Agent。
3. 给出具体任务调用 Skill（可直接使用各目录 `agents/openai.yaml` 中定义的默认提示词）：
   - `Use $website-macos-icon to download the official favicon candidates so I can choose one for a macOS ICNS icon.`
   - `Use $ghost-newsletter-proton to inspect my self-hosted Ghost newsletter proxy setup and plan a safe deployment or repair.`
   - `Use $cursor-cloud-agents-purge to list my Cursor cloud agents, back up the ones I choose, and permanently delete them.`
4. 按对应 `SKILL.md` 中的备份、确认与验收门禁完成操作。

## 用法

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

- `SKILL.md` 定义 Frontmatter 触发描述、硬性规则、执行步骤与验收标准。
- `agents/openai.yaml` 提供展示名、简短描述与默认提示词，供兼容运行时读取。
- `references/`、`scripts/` 与 `tests/` 仅在 `SKILL.md` 引用或维护辅助脚本时按需打开。
- `ghost-newsletter-proton` 的维护者打包说明见 [ghost-newsletter-proton/README.md](./ghost-newsletter-proton/README.md)。

## 测试

在仓库根目录运行内置辅助脚本的回归测试：

```bash
python3 -m unittest discover -s ghost-newsletter-proton/tests -v
python3 -m unittest discover -s website-macos-icon/tests -v
```

- `ghost-newsletter-proton/tests` 包含 7 项离线单元测试，校验 `scripts/check_acceptance.py`（无需 Docker 或联网）。
- `website-macos-icon/tests` 包含 10 项 macOS 打包测试，校验 `scripts/package_icns.py`。沙箱终端下 `iconutil` 可能报 `Invalid Iconset`，按 [website-macos-icon/SKILL.md](./website-macos-icon/SKILL.md) 说明在沙箱外运行即可。
- `cursor-cloud-agents-purge` 为纯文档型 Skill，不含测试套件。

## 许可证

MIT 许可证。详见 [LICENSE](./LICENSE)。
