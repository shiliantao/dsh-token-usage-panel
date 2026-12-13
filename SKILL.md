---
name: dsh-token-usage-panel
description: "Install, configure, verify, or debug the DSH token-spend panel — the sidebar-foot window that prices every model call in 元 from your session logs and shows today, the last 7 days and an all-time total, split by account route and API-key route. Use when asked to add an API cost/usage panel to DeepSeek Harness, to explain why its numbers differ from the platform bill, to change or override the token price table, to add statutory holidays for peak/off-peak pricing, or to re-verify the amount a day shows."
---

# DSH token-spend panel

This repository **is** the skill: a DSH bundle plus the instructions to install and verify it.
The panel renders a read-only billing window at the sidebar foot, prices every
`assistant/message` call with the official DeepSeek rate table, and shows **today**, **the last
7 days** and **all-time**, separated by billing channel.

- Plugin code: `plugin/` in this repository.
- Screenshots: `assets/` (dark, light, and its place in the sidebar).
- Tests: `tests/`.

## When to use

- The user wants an API cost/usage panel in DSH, or wants this one installed.
- A number looks wrong and you must explain where it comes from.
- The price table needs a correction (relay/reseller endpoint, negotiated rate, new model).
- Statutory holidays must be treated as off-peak.
- The user asks how much a day or a run cost.

## Install the panel

Two paths; prefer the first when the `plugin_manager` tool is available.

1. **Through the agent.** Call `plugin_manager` with `action: install_bundle` and `target` set
   to the absolute path of this repository's `plugin/` directory. Read the returned
   `application`: only `applied` means the row is live.
2. **Through the UI.** Settings → **Plugins** → **Add plugin** → paste the same absolute
   directory path, then refresh the page.

The Host half needs a plugin-row reload (disable then enable) or a DSH restart after an edit;
the browser half needs a page refresh. `INSTALL.md` has the step-by-step version.

## Install the skill itself

Copy this directory's `SKILL.md` and `skill-references/` into `$DSH_HOME/skills/dsh-token-usage-panel/`
(or clone the repository there), and the agent working in DSH will find it by its description.

## Verify it works

- The client slot `sidebar.footer.action` must show an occupant with id `api-usage`.
- The Host route `/plugins/dsh-api-usage/summary?days=14&tz=-480` answers the authenticated
  page only — an anonymous call returns **401**, which is correct, not a fault.
- Numbers: `sum(每日扣费) = today + earlier days = sum(按通道)`; the all-time card must be at
  least the 7-day card. Full checks in `skill-references/verify.md`.

## Configuration

`prices.json` beside `plugin/index.js` overrides the built-in table and adds holiday dates;
reload the row to apply. Schema, the shipped rates and the peak rule are in
`skill-references/pricing.md`. Never invent a rate to make a number look right — an unpriced
model must stay `—` and be excluded from the money.

## What the numbers mean

```
费用 = 未缓存输入 × 输入单价 + 缓存写入 × 输入单价 + 缓存命中 × 缓存命中单价 + 输出 × 输出单价
```

- Session logs are the only source: usage from another machine, another profile or the
  platform console never appears here.
- The all-time total reads up to 500 sessions; the chart, call count, model split and cache
  rate describe the 14 days ending today.
- Peak/off-peak follows the `step/start` time of the request, Beijing time, Monday–Friday
  `09:00–12:00` and `14:00–18:00`; everything else is off-peak at half price.
- Holidays are not built in. Without them a weekday holiday is priced at peak.

## Do not

- Do not add a fallback price for an unknown model, and do not silently drop unpriced calls
  from the token counts — both make the panel lie.
- Do not change the route's `auth` to `anonymous` to make your own curl easier. Verify
  through the authenticated page, or read the Host test instead.
- Do not treat the screenshots in `assets/` as proof the panel is live: they are rendered
  from the shipped component tree over a real snapshot.
