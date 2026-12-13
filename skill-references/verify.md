# Verify a number

## 1. The panel's own invariants

These must hold for every snapshot; a failure means a real defect, not a rounding quirk.

- `sum(每日扣费 柱) = 今日扣费 + 其余天` — the chart and the cards describe one window.
- `sum(按通道 金额) = 近 14 天合计` — the channel rows partition the window.
- `近 7 日 ≤ 累计`; `今日 ≤ 近 7 日`.
- `按模型 金额` sums to the same window total.
- Cache hit rate equals `缓存读取 / (缓存读取 + 未缓存输入 + 缓存写入)`.

## 2. Recompute one day by hand

Use the rate table in `pricing.md` and the token split the panel prints on hover:

```
day = (uncached × miss + cacheWrite × miss + cacheRead × hit + output × out) / 1e6
```

Pick a Sunday for an exact check: the whole day is off-peak, so the aggregate multiplication
has no peak/off-peak mixing. A weekday mixes rates per call and cannot be recomputed from day
totals alone.

## 3. The two headless harnesses

```bash
node tests/test-host.mjs      # Host: pricing, channels, lifetime, failure paths
node tests/test-client.mjs    # Client: renders the real component tree, asserts the copy
```

Both print one `ok <assertion>` line each and end with `HOST OK` / `CLIENT OK`. The Host one
asserts the rule directly: one million uncached input tokens at peak = ¥2.0000, at off-peak =
¥1.0000, one million cache hits off-peak = ¥0.0200.

## 4. When the total disagrees with the platform bill

Check, in order: whether the key is bound to a relay (override the table); whether the
deployment bills search/OCR/speech (not priced here); whether holidays are in the override;
whether the usage happened in another profile or machine (not visible here). The panel never
guesses — an unpriced call is reported, not priced.
