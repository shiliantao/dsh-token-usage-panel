# API usage

A read-only billing panel at the sidebar foot. It prices every model call in 元 with the official DeepSeek rate table and shows **today** and **the last 7 days** — for the account route and the API-key route separately, then combined.

## Where it lives

- **Trigger** — a `扣费` / `Spend` action at the foot of the left sidebar, beside the existing footer actions, showing today's spend. In the collapsed rail it is a 36px icon.
- **Window** — opens anchored above the trigger, so the sidebar's own overflow clip cannot cut it. Click outside, press `Esc`, or use the close button to dismiss it; the refresh button re-reads immediately.

## What it shows

| Part | Meaning |
|---|---|
| 累计扣费 / All-time | Money for every call in every session this profile has logged, with the call and token counts and the first day it saw. |
| 今日扣费 / Today | Money owed for calls made since local midnight, with the token volume and call count underneath. |
| 近 7 日扣费 / Last 7 days | The same over the last seven local days. |
| 今日 token / 近 7 日 token | Token volume behind those amounts. |
| 每日扣费 / Daily spend | One stacked bar per day, split by billing channel. Amounts are not printed on the plot: hovering a bar reveals that day's spend with its tokens and calls, and the line above the chart states the peak, the low and how many days carried spend. |
| 按通道 / By channel | One row per channel: amount, share, calls, today's amount, models used. |
| 按模型 / By model | Amount per model, with tokens, calls and the channel it ran on. A model with no published rate reads `—` and is excluded from the money. |
| Footer | Account balance and bonus, plus the billing-details link. |

## How the amount is produced

The Host half folds the `assistant/message` usage records already stored in your session logs and prices each call:

```
费用 = 未缓存输入 × 输入单价 + 缓存写入 × 输入单价 + 缓存命中 × 缓存命中单价 + 输出 × 输出单价
```

- All four token kinds come from the provider's own accounting, so the inputs are exact rather than estimated.
- **Every session in this profile is read** (up to 500, newest first), so the all-time total is the whole corpus. The chart, call count, model split and cache rate describe the **14 days** ending today; older calls still count in the all-time total.
- **Cache writes are billed at the cache-miss input rate.** DeepSeek publishes only hit and miss input prices; a written cache is a miss on the way in.
- **Peak/off-peak follows the request, not the answer.** A call is classified by the `step/start` time that opened its request, in Beijing time (UTC+8, no daylight saving): Monday–Friday `09:00–12:00` and `14:00–18:00` are peak; everything else, weekends included, is off-peak at half price.
- Prices in 元 per million tokens, as published: `deepseek-flash` hit `0.04 / 0.02`, miss `2 / 1`, output `8 / 4`; `deepseek-v4-pro` hit `0.30 / 0.15`, miss `9 / 4.5`, output `27 / 13.5` (peak / off-peak). The retired alias `deepseek-v4-flash` is billed at the Flash rate.
- Source: [模型 & 价格](https://api-docs.deepseek.com/zh-cn/quick_start/pricing), checked 2026-12-13. The window prints this basis, plus whether the current moment is peak or off-peak.

## Overriding the table

Create `prices.json` beside `index.js` and reload the plugin row (disable then enable). Anything it omits keeps the built-in default:

```json
{
  "checkedAt": "2026-12-13",
  "url": "https://api-docs.deepseek.com/zh-cn/quick_start/pricing",
  "holidays": ["2026-10-01", "2026-10-02"],
  "prices": {
    "deepseek-flash": { "hit": [0.04, 0.02], "miss": [2, 1], "out": [8, 4] },
    "some-relay-model": { "hit": [0.1, 0.1], "miss": [4, 4], "out": [12, 12] }
  }
}
```

Use it when the API key is bound to a reseller or relay endpoint whose rates differ, or to add statutory holidays. **Holidays are not built in**: without them a weekday holiday is priced at peak, so add the dates you care about.

## Precision and its limits

- Amounts are shown to four decimals below ¥10, two above, and `<¥0.0001` when smaller; the sum is over exact token counts, so it matches a rate-table multiplication call by call.
- The panel prices list rates, not your invoice: tax, promotional discounts, free credit and any negotiated rate are not modelled. A price change published after the checked date is not reflected until the table is updated.
- Calls from providers with no rate in the table are counted in `未定价` and excluded from every amount — the panel never invents a price.
- Only session logs in this installation are read: usage on another machine, another profile, or the platform web console never appears, so the all-time total covers what this profile logged.
- The all-time total reads up to 500 sessions, newest first; past that cap the card says `仅最近 N 个会话` so a truncated total is never presented as complete.
- A call that finishes after a peak boundary but started before it is priced by its start time, matching how the platform bills by receipt time.
