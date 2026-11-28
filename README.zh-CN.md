# Skills

[English](README.md) | **中文**

一组面向重复工作流的 Agent Skill 合集。每个 Skill 是一个目录，内含 `SKILL.md`（以及可选的脚本、参考资料），Agent 可按说明从头到尾执行。

## 技能列表

| Skill | 用途 |
| --- | --- |
| [cursor-cloud-agents-purge](cursor-cloud-agents-purge/) | 通过 Cloud Agents API **永久删除** Cursor 云端 Agent 对话（全部、仅已归档、或指定子集）。会先备份；删除不可撤销。 |
| [ghost-newsletter-proton](ghost-newsletter-proton/) | 部署、修复或升级 Mailgun 兼容代理，让自建 Ghost 的 newsletter 经 Proton Mail 发送（SMTP Token 或无头 Bridge）。 |
| [website-macos-icon](website-macos-icon/) | 下载官网 favicon / 品牌图标，或将选定图片打成适用于 Finder 与 Dock 的 macOS ICNS。 |

## 目录结构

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

## 使用方式

1. 打开需要的 Skill 目录。
2. 先读 `SKILL.md`——里面写明适用场景和具体步骤。
3. 仅在 Skill 要求时，再打开 `references/` 或 `scripts/` 中的关联文件。

这些 Skill 面向能按名称与描述加载 skill 包的 Agent 运行时；也可以人工按步骤执行。

## 许可协议

[MIT](LICENSE)
