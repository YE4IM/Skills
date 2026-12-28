# 变更日志

[English](./CHANGELOG.md) | [**中文**](./CHANGELOG-zh-CN.md)

## Unreleased

首批六个独立 Agent Skill 合集，包含双语仓库文档、OpenAI Agent 元数据、辅助脚本与单元测试。

### 新增功能

- 新增 `115-video-organizer` Skill（`SKILL.md`、`references/115-api-and-rules.md`、`scripts/parse_lib.mjs`、`scripts/run_batch.js`、`scripts/run_all.mjs`、`tests/` 中的 164 项离线测试与 `agents/openai.yaml`），支持通过 `ego-browser` 按限速批次安全展平 115 网盘（`115.com`）子目录中的视频文件夹并规范化文件名。
- 新增 `cursor-cloud-agents-purge` Skill（`SKILL.md` 与 `agents/openai.yaml`），支持使用临时 API Key 备份并永久删除 Cursor 云端 Agent 对话。
- 新增 `dufs-deploy` Skill（`SKILL.md` 与 `agents/openai.yaml`），支持在全新 Ubuntu VPS 上通过 Docker Compose 与 Let's Encrypt DNS-01（`acme.sh` 与 Cloudflare）部署仅私有读写、需密码认证的 `dufs` 文件服务器。
- 新增 `ghost-newsletter-proton` Skill（`SKILL.md`、`README.md`、`references/`、`scripts/check_acceptance.py`、`tests/test_check_acceptance.py` 中的 7 项离线单元测试与 `agents/openai.yaml`），用于部署、修复或升级经 Proton Mail 发送自建 Ghost Newsletter 的 Mailgun 兼容代理。
- 新增 `static-site-clean-urls` Skill（`SKILL.md`、`references/runtime-adapters.md`、`scripts/check_static_urls.py`、`tests/test_check_static_urls.py` 中的 12 项离线单元测试与 `agents/openai.yaml`），用于审计或改造静态多页 HTML 站点，使其在 `http(s)` 下使用不含 `index.html` 的干净目录 URL 并完整兼容本地 `file://` 预览（含 `404.html`）。
- 新增 `website-macos-icon` Skill（`SKILL.md`、`scripts/package_icns.py`、`tests/test_package_icns.py` 中的 10 项 macOS 打包测试与 `agents/openai.yaml`），用于下载官网 favicon 或品牌图标并打包为 macOS `.icns` 图标。
- 新增双语仓库文档（`README.md` 与 `README-zh-CN.md`）及 MIT `LICENSE`。
