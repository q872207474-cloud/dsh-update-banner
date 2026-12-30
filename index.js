/**
 * Host half of the DSH update banner bundle.
 *
 * Checks the running DSH version against the latest published version of
 * @deepseek-ai/dsh at startup and once a day, keeps the result in memory,
 * and serves it as JSON on a web route the Client half fetches.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';

const execFileAsync = promisify(execFile);

const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000; // re-check once a day
const ROUTE_PATH = '/api/dsh-update-banner';
const RELEASES_DIR = '/opt/deepseek-harness/releases';
// The systemd deployment pins the service to one release in this drop-in;
// an upgrade must repoint it, or the restarted service runs the old release.
const DROP_IN = '/etc/systemd/system/dsh-web.service.d/50-harness-version.conf';

/**
 * Compare two semver-ish versions, returning true when `latest` is newer.
 * Prerelease tags (e.g. -rc.4) only matter at equal numeric cores.
 */
function isNewer(local, latest) {
  const parse = (v) => {
    const [core, pre] = v.split('-', 2);
    return { nums: core.split('.').map((n) => Number.parseInt(n, 10) || 0), pre: pre ?? '' };
  };
  const a = parse(local);
  const b = parse(latest);
  const len = Math.max(a.nums.length, b.nums.length);
  for (let i = 0; i < len; i += 1) {
    const delta = (b.nums[i] ?? 0) - (a.nums[i] ?? 0);
    if (delta !== 0) return delta > 0;
  }
  // Equal cores: a release outranks its own prerelease.
  return b.pre !== '' && a.pre === '';
}

export const inject = ['webServer'];

export function apply(ctx) {
  let state = { status: 'checking', local: null, latest: null, hasUpdate: false };
  let upgrading = false;

  async function upgrade() {
    if (upgrading) return;
    upgrading = true;
    try {
      // Keep the interactive launcher consistent: --prefix /usr/local matches
      // /usr/local/bin/dsh -> /usr/local/lib/node_modules/@deepseek-ai/dsh.
      await execFileAsync('npm', ['install', '-g', '--prefix', '/usr/local', `@deepseek-ai/dsh@${state.latest}`]);
      // Ensure the pinned release tree exists; a local install reproduces the
      // releases/<version>/node_modules layout the drop-in expects.
      const releaseDir = `${RELEASES_DIR}/${state.latest}`;
      if (!existsSync(`${releaseDir}/node_modules/@deepseek-ai/dsh/package.json`)) {
        await execFileAsync('npm', ['install', '--prefix', releaseDir, `@deepseek-ai/dsh@${state.latest}`]);
      }
      // Repoint the drop-in (ExecStart and PATH both embed releases/<version>).
      const dropIn = await readFile(DROP_IN, 'utf8');
      const updated = dropIn.replaceAll(`releases/${state.local}`, `releases/${state.latest}`);
      if (updated === dropIn) throw new Error(`drop-in does not reference releases/${state.local}`);
      await writeFile(DROP_IN, updated);
      await execFileAsync('systemctl', ['daemon-reload']);
    } catch (error) {
      upgrading = false;
      state = { ...state, status: 'error', error: String(error) };
      return;
    }
    // The restart stops this very Host process; fire it detached after the response flushes.
    execFile('systemctl', ['restart', 'dsh-web']);
  }

  async function check() {
    try {
      const [{ stdout: localOut }, { stdout: remoteOut }] = await Promise.all([
        execFileAsync('dsh', ['--version']),
        execFileAsync('npm', ['view', '@deepseek-ai/dsh', 'version']),
      ]);
      const local = localOut.trim().split('\n')[0];
      const latest = remoteOut.trim();
      state = { status: 'ok', local, latest, hasUpdate: isNewer(local, latest) };
    } catch (error) {
      state = { status: 'error', local: null, latest: null, hasUpdate: false, error: String(error) };
    }
  }

  ctx.effect(() => {
    void check();
    const timer = setInterval(() => { void check(); }, CHECK_INTERVAL_MS);
    return () => clearInterval(timer);
  }, 'dsh-update-banner: version check');

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: ROUTE_PATH,
    auth: 'required',
    handler: (req, res) => {
      const send = (body, status) => {
        res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(body));
      };
      if (req.method === 'POST') {
        if (state.status !== 'ok' || !state.hasUpdate) { send({ ok: false, reason: 'no-update' }, 409); return; }
        if (upgrading) { send({ ok: false, reason: 'already-upgrading' }, 409); return; }
        send({ ok: true, from: state.local, to: state.latest }, 200);
        void upgrade();
        return;
      }
      send(state, 200);
    },
  }), 'dsh-update-banner: state route');
}
