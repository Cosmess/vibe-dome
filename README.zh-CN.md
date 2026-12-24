# vibe-dome

[Português](https://github.com/Cosmess/vibe-dome/blob/main/README.md) · [English](https://github.com/Cosmess/vibe-dome/blob/main/README.en.md) · **中文** · [Русский](https://github.com/Cosmess/vibe-dome/blob/main/README.ru.md)

**为 vibe coder 打造的“铁穹”。**

就像导弹防御系统一样，vibe-dome 会在伪造的、恶意的或由 AI 臆造的软件包落入你的项目之前将其发现并拦截。你照常提需求，AI 照常安装，威胁在半路就被击落。

在 Claude Code 中安装插件即可。无需配置，无需额外命令，无需阅读文档。

[![许可证: Apache-2.0](https://img.shields.io/badge/%E8%AE%B8%E5%8F%AF%E8%AF%81-Apache--2.0-blue.svg)](https://github.com/Cosmess/vibe-dome/blob/main/LICENSE)

> **状态：** 0.1，首个版本。可在 Claude Code 中配合 npm、pip 和 uv 使用；尚未在 Windows 的 PowerShell 工具中测试。带有证据的真实进度记录在 [`docs/progress.md`](https://github.com/Cosmess/vibe-dome/blob/main/docs/progress.md)（葡萄牙语）。

## 问题

你让智能体“安装 axios”，却打成了 `axxios`。或者 AI 自己编出一个看起来很像真的名字。智能体毫不犹豫地运行 `npm install`，一个带后门的伪造包就进入了你的项目，并能访问你的文件、令牌和环境变量。

vibe coder 往往不看就接受 AI 安装的一切。这正是发布伪造包的人瞄准的对象。

## 拦截方式

```
你："安装 axxios"
Claude：npm install axxios
vibe-dome：我已停止安装：`axxios` 看起来是在模仿 `axios`。你是想安装 `axios` 吗？
你："是的"
Claude：npm install axios   ✓
```

一切正常时，vibe-dome 保持安静：安装照常进行，没有警告，也没有提问。在我们测量的项目中，首次检查最长用时 13 秒；重复检查不到 2 秒。

| 威胁 | 示例 | 处理方式 |
|---|---|---|
| 模仿热门包 | 用 `axxios` 冒充 `axios` | 拦截并建议正确的包 |
| 已知恶意软件 | `axois`（`MAL-2025-15245`） | 拦截；即使添加例外也不放行 |
| 不存在的包 | AI 编造的名字 | 拦截 |
| 把导入名当成包名 | `cv2`、`sklearn` | 拦截并建议 `opencv-python`、`scikit-learn` |
| 刚被劫持的版本 | `axios@1.14.1`，已从 npm 撤下 | 拦截；依赖解析从不选择发布不足 3 天的版本 |
| 新建且几乎无人使用的包 | 昨天才发布 | 拦截 |
| 安装脚本 | `postinstall`、`setup.py` | 在 Claude 会话中禁用脚本 |
| 不可信来源 | git URL、tarball、被替换的 registry | 拦截 |

规则作用于整棵依赖树，而不仅仅是被请求的那个包。

## 安装

需要 [Node](https://nodejs.org) 22.12 或更高版本。在 Claude Code 中运行：

```
/plugin marketplace add Cosmess/vibe-dome
/plugin install vibe-dome
```

就这样。重新打开 Claude Code，会有一行提示确认“铁穹”已启用。想看到拦截效果，可以让 Claude “安装 `@vibe-dome/canary`”，这是我们的测试包。如需卸载，请使用 `/plugin uninstall vibe-dome`。

## 终端中的 CLI（从源码）

无需它也能受到保护。需要 Node 22.12 或更高版本以及 pnpm。CLI 只查询 npm、PyPI 和 OSV 的元数据，不会安装任何东西。

```bash
git clone https://github.com/Cosmess/vibe-dome && cd vibe-dome
pnpm install --frozen-lockfile && pnpm build
node packages/cli/dist/bin.js check npm axxios      # 仿冒 axios：拦截
node packages/cli/dist/bin.js check pypi cv2        # 导入名：建议 opencv-python
node packages/cli/dist/bin.js scan --cwd ../meu-app # 已安装版本中的恶意软件
node packages/cli/dist/bin.js doctor                # 插件是否已安装并在拦截？
node packages/cli/dist/bin.js allow npm my-package  # 放行某个包的一个版本；只能由你本人在终端运行
node packages/cli/dist/bin.js remove                # 卸载插件并删除 ~/.vibe-dome
```

`check` 检查该包以及会随之安装的依赖；`scan` 在项目已有的版本中查找已知恶意软件（`package-lock.json`、`uv.lock` 或 `requirements.txt`）。退出码：`0` 放行，`1` 拦截，`2` 出错；`--json` 输出完整结果，`--offline` 只依据本地列表判断。提示信息为葡萄牙语或英语，取决于 Claude Code 或电脑的语言。

想试用对 hook 的修改，请构建插件并用它打开 Claude Code：

```bash
pnpm build:plugin
claude --plugin-dir plugins/claude-code
```

hook 会检查并拦截，应用 3 天的版本时间限制（npm 和 pip），并阻止未知的安装脚本。使用 uv 时，3 天限制只适用于所请求的包，不适用于它的依赖。

## 0.1 版本的覆盖范围

| 项目 | 覆盖 |
|---|---|
| 智能体 | Claude Code |
| Node | npm（`npm`、`npx`） |
| Python | pip 和 uv |
| 系统 | Windows、macOS 和 Linux |

`pnpm`、`yarn`、`bun` 和 `poetry` 暂不分析。为了不让它们变成绕过的捷径，vibe-dome 会在 Claude Code 中拒绝这些命令，并说明你可以在自己的终端中运行它们。

## 原则

- **由代码决定，而不是 AI。** 没有任何语言模型来判断一个包是否安全。即使智能体被欺骗，拦截依然有效（[ADR-0002](https://github.com/Cosmess/vibe-dome/blob/main/docs/adr/0002-decisao-deterministica-o-llm-so-explica.md)）。
- **有疑问就拦截。** 出错、超时或无法理解的命令都会导致拦截（[ADR-0004](https://github.com/Cosmess/vibe-dome/blob/main/docs/adr/0004-falha-fechada-e-so-allow-ou-deny.md)）。
- **只有人可以设置例外。** 智能体永远不能放行被拦截的包。
- **少误报是硬性要求。** 每一次误报都会被统计并成为测试用例。
- **零繁琐。** 安装插件是唯一的步骤（[ADR-0006](https://github.com/Cosmess/vibe-dome/blob/main/docs/adr/0006-zero-burocracia-plugin-e-o-unico-passo.md)）。
- **无遥测。** 除了查询 registry 和 OSV，没有任何数据离开你的机器。
- **不承诺 100%。** README 和提示信息只陈述实际测得的结果。

## 已知限制

- 在 0.1 版本中，只能看到由 Claude Code 发起的安装。通过脚本（`bash setup.sh`）、终端或其他智能体执行的安装会直接通过。本地代理计划在之后提供。
- 只在 `import` 时运行的恶意代码，只有在已被 OSV 报告，或者包是新建且几乎无人使用时才会被拦截。
- 名字原创且存在已久的伪造包可能会漏过。
- Lovable、Bolt 和 Replit 在它们自己的服务器上安装，超出插件的范围。
- 拥有机器完全访问权限的进程可以关闭 vibe-dome。

[威胁模型](https://github.com/Cosmess/vibe-dome/blob/main/docs/threat-model.md)详细列出了每条攻击路径、对应的控制措施以及剩余风险。

## 路线图

| 阶段 | 内容 |
|---|---|
| 0 | 基础：monorepo、CI、威胁模型、测试用例 |
| 1 | 规则核心与 CLI（`check`、`scan`） |
| 2 | Claude Code 钩子与自我保护 |
| 3 | 插件与 **0.1 版本** |
| 之后 | pnpm、yarn、bun 和 poetry；Codex、Copilot 和 Cursor；本地代理；GitHub Action；公开基准测试 |

详情见 [`ROADMAP.md`](https://github.com/Cosmess/vibe-dome/blob/main/ROADMAP.md)。

## 文档

项目文档使用葡萄牙语编写。

- [规格说明](https://github.com/Cosmess/vibe-dome/blob/main/docs/SPEC.md)
- [架构](https://github.com/Cosmess/vibe-dome/blob/main/docs/architecture.md)
- [威胁模型](https://github.com/Cosmess/vibe-dome/blob/main/docs/threat-model.md)
- [架构决策记录（ADR）](https://github.com/Cosmess/vibe-dome/blob/main/docs/adr/README.md)
- [进度](https://github.com/Cosmess/vibe-dome/blob/main/docs/progress.md)

## 参与贡献

请阅读 [`CONTRIBUTING.md`](https://github.com/Cosmess/vibe-dome/blob/main/CONTRIBUTING.md)。发现伪造包漏过，或者合法包被拦截？请提交 issue：每一次绕过和每一次误报都会成为测试用例。vibe-dome 自身的漏洞请按 [`SECURITY.md`](https://github.com/Cosmess/vibe-dome/blob/main/SECURITY.md) 私下报告。

## 许可证

[Apache-2.0](https://github.com/Cosmess/vibe-dome/blob/main/LICENSE)。Copyright 2026 Cosme Sousa 及贡献者。
