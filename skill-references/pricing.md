# Rates, peak rule, and the override file

## Shipped table

元 per million tokens, `peak / off-peak`. Source:
[模型 & 价格](https://api-docs.deepseek.com/zh-cn/quick_start/pricing), checked 2026-12-13.

| Model | Cache hit | Cache miss | Output |
|---|---|---|---|
| `deepseek-flash` | 0.04 / 0.02 | 2 / 1 | 8 / 4 |
| `deepseek-v4-pro` | 0.30 / 0.15 | 9 / 4.5 | 27 / 13.5 |

- Retired aliases `deepseek-v4-flash` and `deepseek-v4-flash-vision-exp` bill at the Flash rate.
- Cache writes are billed at the **cache-miss input** rate: DeepSeek publishes only hit and
  miss input prices.
- Any other model is unpriced: counted in `未定价`, excluded from every amount, shown as `—`.

## Peak rule

Beijing time (UTC+8, no daylight saving). Monday–Friday `09:00–12:00` and `14:00–18:00` are
peak; every other moment, including weekends and statutory holidays, is off-peak at half
price. A call is classified by the `step/start` time that opened its request, not by when the
answer finished — a long generation must not drift across the boundary.

## Override file

Create `prices.json` next to `plugin/index.js`, then reload the row. Omitted fields keep the
defaults above; `hit`, `miss` and `out` must each be `[peak, offPeak]`.

```json
{
  "checkedAt": "2026-12-13",
  "url": "https://api-docs.deepseek.com/zh-cn/quick_start/pricing",
  "holidays": ["2026-10-01", "2026-10-02", "2026-10-03"],
  "prices": {
    "some-relay-model": { "hit": [0.1, 0.1], "miss": [4, 4], "out": [12, 12] }
  }
}
```

Use it when the key is bound to a reseller or relay endpoint whose rates differ, or to add the
statutory holidays you care about. The window prints `已应用本地价格文件` while an override is
in force, so the basis is never ambiguous.

## What the panel does not price

Tax, promotional discounts, free credit, negotiated rates and search/OCR/speech calls are
outside the model rate table. The panel measures model tokens; the wallet line is the
account's own balance, not a projection from these rates.
