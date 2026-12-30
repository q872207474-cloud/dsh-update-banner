# DSH update banner

A background version checker with a scrolling, clickable notice on top of the page.

## What it does

- On startup and once a day, the Host half compares the running DSH version (`dsh --version`) with the latest published version of `@deepseek-ai/dsh` on npm.
- When the published version is newer, the Client half scrolls a notice banner across the top of the page, e.g. "发现 DSH 新版本 0.4.0-rc.2（当前 0.3.0-rc.4）—— 点击即可升级".
- **Hover** pauses the scroll so the text can be read.
- **Click** (or Enter/Space) upgrades in place: the Host runs `npm install -g --prefix /usr/local` (interactive launcher), ensures `releases/<latest>` exists, repoints the systemd drop-in `50-harness-version.conf` from the current release to the new one, daemon-reloads, and restarts the `dsh-web` service. The page reconnects and the banner disappears once the upgraded DSH reports no update.
- When you are up to date, nothing is shown.

## Limitations

- The check needs `dsh` and `npm` on the Host's PATH; the click upgrade additionally needs a writable `/usr/local` npm prefix (matching the launcher symlink) and `systemctl` — the systemd deployment provides both.
- After a click the Host restarts itself, so in-flight conversations rejoin after the restart.
- Version comparison treats prerelease tags as equal-core suffixes (a release outranks its own prerelease).