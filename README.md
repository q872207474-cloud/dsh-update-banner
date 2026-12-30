# dsh-update-banner

A [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) plugin: a background DSH version checker that scrolls a notice banner across the top of the page when a new version is available — hover to pause it, click to upgrade in place.

## What it does

- **Background check** — on startup and once a day, the Host half compares the running DSH version (`dsh --version`) with the latest published version of `@deepseek-ai/dsh` on npm.
- **Scrolling notice** — when a newer version exists, a banner scrolls across the top of the page, e.g. "发现 DSH 新版本 0.4.0-rc.2（当前 0.3.0-rc.4）—— 点击即可升级". When up to date, nothing is shown.
- **Hover pauses** the scroll so the text can be read.
- **Click upgrades** (Enter/Space work too):
  1. `npm install -g --prefix /usr/local` keeps the interactive launcher consistent;
  2. `releases/<latest>` is ensured (the release layout the systemd drop-in pins);
  3. the drop-in `50-harness-version.conf` is repointed from the current release to the new one;
  4. `systemctl daemon-reload` + `systemctl restart dsh-web` — the page reconnects and the banner disappears once the upgraded DSH reports no update.

## Install

```sh
dsh plugin --profile web add /path/to/dsh-update-banner
```

Or in the Web GUI: **Plugins → Add plugin → local directory**.

## Requirements

- `dsh` and `npm` on the Host's PATH (the check runs in the Host process).
- Click upgrade additionally needs a writable `/usr/local` npm prefix and `systemctl` — the stock systemd deployment provides both.

## Limitations

- The banner is informational until clicked; the upgrade restarts the Host, so in-flight turns rejoin after the restart.
- Version comparison treats prerelease tags as equal-core suffixes (a release outranks its own prerelease).
- `engines.dsh` covers the 0.3.x and 0.4.x lines; a future major line needs the range updated.

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)