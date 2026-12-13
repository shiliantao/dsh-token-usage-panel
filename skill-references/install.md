# Install and reload

The human-facing walkthrough is [`../INSTALL.md`](../INSTALL.md); this file is the agent's checklist.

## What a correct install looks like

`plugin_manager` `install_bundle` returns a record. Read these fields, not the log:

| Field | Meaning |
|---|---|
| `application: "applied"` | The row is live now. Any other value carries `nextStep` — follow it. |
| `warnings: []` | Nothing else to reconcile. |
| `packageResult.exitCode: 0` | The package resolved from its directory. |

Installing links the directory into the profile, so later edits take effect in the Host process
only after the row reloads: disable then enable the entry (`set_plugin`, target
`include:api-usage`), or restart DSH.

## Client half

The browser module is fetched when the page loads. After installing or editing it, refresh the
page — `Ctrl+Shift+R` if the old bundle is cached. There is no dev server in a packaged Desktop
install, so client edits never appear without a refresh.

## First run

- The sidebar foot shows a 36px bar-chart icon. Hovering reports today's spend and tokens;
  clicking opens the window.
- If the icon is missing, the client half did not load: check the DSH log for a client-module
  error, and confirm `plugin/package.json` still exports `./client`.
- If the icon is present but the window reports `无法连接到用量服务`, the Host route is not
  registered. Disable and enable the row, then reopen the window.

## Uninstall

`plugin_manager` `remove_bundle` with `dsh-api-usage`, or remove it in Settings → Plugins. The
panel keeps no state of its own.
