# 安装流程

## 0. 前置条件

- DSH 0.3.0-rc.1 或更新版本（插件路由的鉴权默认值从这一版起是「必须登录」）。
- 本仓库已下载到本地（`git clone`，或直接下载 ZIP 解压）。

## 1. 安装插件（两种方式，任选）

### 方式 A：让 DSH 自己装（推荐）

在 DSH 里对 agent 说：

> 用 plugin_manager 安装 `D:\dsh-token-usage-panel\plugin`

agent 会调用 `plugin_manager` 的 `install_bundle`，并读回结果。

### 方式 B：界面上装

```text
Settings → Plugins → Add plugin
   Package name or address:  <本仓库绝对路径>\plugin
```

## 2. 判断是否装成功

`install_bundle` 的返回值里只看三个字段：

| 字段 | 含义 |
|---|---|
| `application: "applied"` | 插件行已生效；其它值会带 `nextStep`，按它处理 |
| `warnings: []` | 没有遗留冲突 |
| `packageResult.exitCode: 0` | 包已从该目录解析成功 |

界面上则看 **Plugins** 列表里出现 `dsh-api-usage`，状态为已启用。

## 3. 让面板出现

1. **刷新页面**（`Ctrl+Shift+R`）——前端模块只在页面加载时取一次，不刷新看不到。
2. 左侧栏底部会出现一个柱状图小图标；悬停显示「今日扣费 ¥x · y tok」，点击打开窗口。

如果图标没出现：说明前端模块没加载，检查 DSH 日志里的 client-module 报错，并确认 `plugin/package.json` 仍然导出 `./client`。

## 4. 改了代码之后怎么让它生效

| 改了什么 | 生效方式 |
|---|---|
| `plugin/client.js`（前端） | 刷新页面；浏览器缓存顽固时 `Ctrl+Shift+R` |
| `plugin/index.js`（宿主） | 禁用再启用插件行（`set_plugin`），或重启 DSH |
| `plugin/prices.json`（价目） | 同上：禁用再启用插件行 |

## 5. 把技能也装上（可选，让 agent 会自己处理）

```bash
git clone <repo> "$DSH_HOME/skills/dsh-token-usage-panel"
```

`SKILL.md` 与 `skill-references/` 会在该目录下被 DSH 识别；之后 agent 可以自行完成安装、核对金额、改价目表。

## 6. 卸载

`plugin_manager` 的 `remove_bundle`（target 为 `dsh-api-usage`），或在 Settings → Plugins 里移除。面板不保存任何自有状态，删掉即可。

## 7. 验证数字是否可信

见 `skill-references/verify.md`：面板自身的不变量、单日手算方法、以及两条自测脚本。
