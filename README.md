# DSH Token 消耗可视化面板

给 DeepSeek Harness（DSH）用的 token 扣费面板：侧边栏底部一个图标，点开就是一张按官方价目算出来的账单。

![面板截图：累计 / 今日 / 近 7 日扣费，每日扣费柱状图，账户端与 API 端分列](assets/panel-dark.png)

它不做估算：每次调用的 token 数取自会话日志里提供方自己的计量，再按官方单价逐项相乘；金额精确到 4 位小数，每一天可以手算复核。

## 功能

- **累计扣费**：本 profile 所有会话的全部历史，标注最早一天（最多读 500 个会话，超限时显式标注）。
- **今日 / 近 7 日扣费**：按本地时区切日，同时给出 token 量与调用次数。
- **每日扣费图**：14 天柱状图，金额不同的日子高度不会被拉平；图上不标数字，**鼠标悬停到某一天的柱子上，才浮出当天的扣费金额**（含 token 与调用次数）；标题下另有「最高 ¥x · 最低 ¥y · n 天有扣费」的摘要。
- **按通道**：账户端（`deepseek-account`）与 API 端（`deepseek-official` 及任何 key/端点授权的路由）分别计价，互不混淆。
- **按模型**：金额 + token + 次数 + 所属通道；没有价目的模型显示 `—` 并计入「未定价」，绝不臆造单价。
- **按请求时间判峰谷**：北京时间工作日 9–12、14–18 为高峰，其余半价；用 `step/start` 而非回答完成时间，长回答不会跨边界算错。
- **账户余额**：登录 DeepSeek 账户时显示账户侧余额与计费详情链接（只属于账户端，不是 API 端额度）。

| 深色 | 浅色 |
|---|---|
| ![深色](assets/panel-dark.png) | ![浅色](assets/panel-light.png) |

悬停某一天时，金额浮在该柱子上方（示意，图里定格在 12-08）：

![悬停显示当天扣费](assets/panel-hover.png)

在侧边栏里的位置（右下角那个小图标就是入口）：

![侧边栏位置](assets/panel-context.png)

## 计费口径

元 / 百万 tokens，`高峰 / 空闲`，取自 [DeepSeek 官方价目](https://api-docs.deepseek.com/zh-cn/quick_start/pricing)（2026-12-13 核对）：

| 模型 | 缓存命中 | 缓存未命中 | 输出 |
|---|---|---|---|
| `deepseek-flash` | 0.04 / 0.02 | 2 / 1 | 8 / 4 |
| `deepseek-v4-pro` | 0.30 / 0.15 | 9 / 4.5 | 27 / 13.5 |

```
费用 = 未缓存输入 × 输入单价 + 缓存写入 × 输入单价 + 缓存命中 × 缓存命中单价 + 输出 × 输出单价
```

缓存写入按「未命中输入」计价（官方只公布命中/未命中两档）；旧别名 `deepseek-v4-flash` 按 Flash 价计费。单价或节假日要修正时，在 `plugin/` 里放一个 `prices.json`（照抄 `plugin/prices.example.json`），重载插件行后生效。

## 安装

给使用者的完整步骤见 **[INSTALL.md](INSTALL.md)**。最短路径：

```text
Settings → Plugins → Add plugin → <本仓库路径>/plugin
```

装完刷新页面（`Ctrl+Shift+R`）。

## 作为技能安装

本仓库根目录就是技能目录：`SKILL.md` + `skill-references/`。

```bash
# 让 DSH 的 agent 自己完成安装与核对
git clone <repo> "$DSH_HOME/skills/dsh-token-usage-panel"
```

之后在这个目录里工作时，agent 会依据 `SKILL.md` 的说明完成安装、刷新、核对金额、改价目表与排障。

## 自测

```bash
node tests/test-host.mjs      # 计价规则、通道划分、累计口径、坏会话降级
node tests/test-client.mjs    # 真实组件树渲染 + 文案断言
```

Host 侧断言是可手算的定值：100 万未缓存输入在高峰 = ¥2.0000，空闲 = ¥1.0000；100 万缓存命中在空闲 = ¥0.0200。

## 已知边界

- 只读本机这个 profile 的会话日志：别的机器、别的 profile、平台网页端的用量不会出现在这里。
- 累计最多读 500 个会话，超出时卡片标注「仅最近 N 个会话」，不会把截断值当成完整值。
- 不含税费、促销、赠送额度与搜索/OCR/语音等非模型调用。

## 许可

MIT，见 [LICENSE](LICENSE)。
