<p align="center">
<a href="https://opc.fish" title="OPC.FISH Project."><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/YE4IM/Readme/main/project/assets/opc-fish-project-signature-dark.svg"><img src="https://raw.githubusercontent.com/YE4IM/Readme/main/project/assets/opc-fish-project-signature.svg" alt="OPC.FISH 项目署名" width="720"></picture></a>
</p>

# Skills

[English](./README.md) | [**中文**](./README-zh-CN.md)

面向重复工作流的独立 Agent Skill 合集。每个目录是一份 `SKILL.md`，并带有 OpenAI Agent 元数据；需要时再附参考文档、脚本与测试。

[![License: MIT](https://img.shields.io/badge/License-MIT-2563EB?style=flat&labelColor=1F2A37)](./LICENSE)

[跳转到快速开始](#快速开始)

| Skill | 指南 | 适用范围 | 包含文件 |
| --- | --- | --- | --- |
| [115-video-organizer](./115-video-organizer/) | [`SKILL.md`](./115-video-organizer/SKILL.md) | 通过 `ego-browser` 与 115 网页 API，按从旧到新、限速分批的方式展平 115 网盘（`115.com`）子目录中的视频文件夹并规范化文件名。阻止对根目录 `cid=0` 操作，仅在确认所有移动文件已存在于目标根目录后才将空文件夹移入回收站。 | `references/`、`scripts/`、`tests/`、`agents/openai.yaml` |
| [cursor-cloud-agents-purge](./cursor-cloud-agents-purge/) | [`SKILL.md`](./cursor-cloud-agents-purge/SKILL.md) | 用临时 API Key 备份后，永久删除 Cursor 云端 Agent 对话（全部、仅已归档或指定子集）。未事先要求取消的 `RUNNING` Agent 会跳过。 | `agents/openai.yaml` |
| [dufs-deploy](./dufs-deploy/) | [`SKILL.md`](./dufs-deploy/SKILL.md) | 在全新 Ubuntu VPS 上使用 Docker Compose 部署仅私有读写（需密码认证）的 `dufs` 文件服务器，通过 `acme.sh` 与 Cloudflare DNS-01 签发 Let's Encrypt 原生 HTTPS 证书，并保持禁用匿名访问。 | `agents/openai.yaml` |
| [ghost-newsletter-proton](./ghost-newsletter-proton/) | [`SKILL.md`](./ghost-newsletter-proton/SKILL.md) | 部署、修复或升级 Mailgun 兼容代理，使自建 Ghost 的 Newsletter 经 Proton Mail 发送（直连 SMTP Token 或无头 Bridge）。 | `references/`、`scripts/`、`tests/`、`README.md`、`agents/openai.yaml` |
| [static-site-clean-urls](./static-site-clean-urls/) | [`SKILL.md`](./static-site-clean-urls/SKILL.md) | 设计、迁移、审计或交叉复核静态多页 HTML 站点，使 `http(s)` 使用不含 `index.html` 的干净目录 URL，同时完整兼容本地 `file://` 预览（含 `404.html`）。 | `references/`、`scripts/`、`tests/`、`agents/openai.yaml` |
| [website-macos-icon](./website-macos-icon/) | [`SKILL.md`](./website-macos-icon/SKILL.md) | 下载官网 favicon 或品牌图标，或直接打包用户已指定的文件，生成适用于 Finder 与 Dock 的 macOS `.icns`。 | `scripts/`、`tests/`、`agents/openai.yaml` |

## 目录

- [概述](#概述)
- [环境要求](#环境要求)
- [安装](#安装)
- [快速开始](#快速开始)
- [用法](#用法)
- [测试](#测试)
- [变更日志](#变更日志)
- [许可证](#许可证)

## 概述

支持按名称与描述加载 `SKILL.md` 的 Agent 可以直接调用；也可以按同一份指南手工执行。无需通过包管理器安装。

> [!WARNING]
> `115-video-organizer` 仅在确认所有移动的视频已存在于目标根目录后，才会将空文件夹及被过滤的广告/非视频残留文件移入 115 回收站（不会永久清空回收站）。`cursor-cloud-agents-purge` 会在一次备份和一次确认之后通过 API 删除，且不可撤销。`ghost-newsletter-proton` 是非官方社区集成，不能替代或绕过 Proton Mail 的群发限制。

## 环境要求

只阅读 Markdown 指南时没有额外依赖。执行某个 Skill 或运行其自带的辅助脚本时，只需要下表已证实的条件：

| Skill | 已证实的要求 |
| --- | --- |
| `115-video-organizer` | 已登录 115 网盘（`115.com`）账号的 `ego-browser`，以及用于运行 `scripts/run_all.mjs` 与单元测试的 Node.js `v18.7+`（推荐 `v20+`）。 |
| `cursor-cloud-agents-purge` | 支持浏览器自动化工具，并已登录 Cursor 账号。 |
| `dufs-deploy` | 一台具备 root SSH 权限（已知密码）且 TCP 443 端口空闲的全新 Ubuntu VPS；已在 Cloudflare DNS 配置 A 记录指向该服务器的域名；以及 Cloudflare DNS-01 凭证（`CF_Email` + `CF_Key`，或带 `Zone:Read` + `Zone:DNS:Edit` 权限的 `CF_Token`，或 `Zone:DNS:Edit` + `CF_Zone_ID`）。 |
| `ghost-newsletter-proton` | 运行 `scripts/check_acceptance.py` 需 Python 3 与 `curl` 7.76.0+。部署主机需 Docker、自建 Ghost 与 Proton Mail。 |
| `static-site-clean-urls` | 运行 `scripts/check_static_urls.py` 与离线单元测试需 Python 3（仅标准库）。压缩 JS 语法校验与 VM 验证脚本可选用 Node.js。 |
| `website-macos-icon` | 运行 `scripts/package_icns.py` 需 macOS、Python 3、ImageMagick（`magick`）与 `iconutil`。处理 SVG 时还需 `rsvg-convert`。 |

## 安装

无需包管理器。可在 GitHub 上直接阅读，或克隆本仓库后，把需要的 Skill 目录复制或软链接到 Agent 运行时的技能目录：

```bash
git clone https://github.com/YE4IM/Skills.git
cd Skills
```

## 快速开始

1. 从上表选择一个 Skill，打开它的 `SKILL.md`。
2. 把该目录加载到能发现 `SKILL.md` 的 Agent 运行时，或直接把目录交给 Agent。
3. 给出具体任务。以下为各 Skill 的 `agents/openai.yaml` 默认提示词：

```text
Use $115-video-organizer to preview and organize video folders and filenames in my 115 Pan directory in safe, rate-limited batches.
Use $cursor-cloud-agents-purge to list my Cursor cloud agents, back up the ones I choose, and permanently delete them.
Use $dufs-deploy to deploy a private password-protected dufs server with Docker Compose and Cloudflare DNS-01 HTTPS on my Ubuntu VPS, and verify all anonymous access is blocked.
Use $ghost-newsletter-proton to inspect my self-hosted Ghost newsletter proxy setup and plan a safe deployment or repair.
Use $static-site-clean-urls to audit or update this static site so http(s) URLs omit index.html while local file:// previews (including 404.html) still work.
Use $website-macos-icon to download the official favicon candidates so I can choose one for a macOS ICNS icon.
```

4. 完成该 Skill 写明的备份、确认或验收门禁后再结束。使用 `115-video-organizer` 时，先确认命名与过滤规则，并在运行完整实盘批次前先用 `--dry-run` 或小规模试运行批次预览。`dufs-deploy` 需从外部机器验证公网 HTTPS、证书以及认证读写与匿名拦截矩阵后再结束。修复 Ghost 代理时，从 [ghost-newsletter-proton/references/operations.md](./ghost-newsletter-proton/references/operations.md) 的故障表开始。使用 `static-site-clean-urls` 时，结束前需运行 `scripts/check_static_urls.py` 并验证 `http(s)` 与 `file://` 运行时行为。用户已经给出图标文件或资源 URL 时，直接打包，不再回官网重找。

## 用法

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

- `SKILL.md` 写触发描述、硬性规则和该 Skill 的决策。较长的操作步骤留在它指向的文件里。
- `agents/openai.yaml` 提供展示名、简短描述和默认提示词。
- `references/`、`scripts/` 与 `tests/` 在 `SKILL.md` 引用时，或在修改辅助脚本时再打开。
- `ghost-newsletter-proton` 的打包说明见 [ghost-newsletter-proton/README.md](./ghost-newsletter-proton/README.md)。测试命令以下一节为准，在仓库根目录运行。

## 测试

```bash
node --test 115-video-organizer/tests
python3 -m unittest discover -s ghost-newsletter-proton/tests -v
python3 -m unittest discover -s static-site-clean-urls/tests -v
python3 -m unittest discover -s website-macos-icon/tests -v
```

- `115-video-organizer/tests` 有 164 项离线测试，覆盖文件名解析、冲突规划、CLI 校验、模拟 115 API 批次与模拟 `ego-browser` 编排，不需要真实 115 账号或联网。
- `ghost-newsletter-proton/tests` 有 7 项离线测试，校验 `scripts/check_acceptance.py`，不需要 Docker 或联网。
- `static-site-clean-urls/tests` 有 12 项离线测试，校验 `scripts/check_static_urls.py`，覆盖内联与外置适配脚本、干净 URL 规则、`404.html` 约束、大小写不一致、`canonical`/`og:url`/`sitemap.xml`、`--static-only` 与 `--json` 输出。
- `website-macos-icon/tests` 有 10 项 macOS 打包测试，校验 `scripts/package_icns.py`。沙箱终端里 `iconutil` 可能报 `Invalid Iconset`，按 [website-macos-icon/SKILL.md](./website-macos-icon/SKILL.md) 的说明在沙箱外运行。
- `cursor-cloud-agents-purge` 和 `dufs-deploy` 是纯文档 Skill，没有测试套件。

## 变更日志

仓库未发布变更见 [CHANGELOG-zh-CN.md](./CHANGELOG-zh-CN.md)。

## 许可证

[MIT 许可证](./LICENSE)。
