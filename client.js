/** Client half: fetches the host's version state and scrolls a notice banner across the top of the page when a new DSH version exists. Hovering pauses the scroll; clicking upgrades in place. */
window.__ModuleLoader__.load({
  id: '@local/dsh-update-banner',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    /** Dictionary namespace owned by this plugin. */
    const NS = 'dshUpdateBanner';
    /** Simplified Chinese copy (the key-set source of truth). */
    const zh = {
      'banner.text': '发现 DSH 新版本 {latest}（当前 {local}）—— 点击即可升级',
      'banner.aria': 'DSH 版本更新提示',
      'banner.upgrading': '正在升级到 {latest}，DSH 即将重启…',
    };
    /** English copy, key-identical to the Chinese source of truth. */
    const en = {
      'banner.text': 'DSH {latest} is available (running {local}) — click to upgrade',
      'banner.aria': 'DSH version update notice',
      'banner.upgrading': 'Upgrading to {latest}; DSH will restart shortly…',
    };
    const CSS = `
.dsh-update-banner { position: fixed; top: 0; left: 0; right: 0; z-index: 900; overflow: hidden; background: var(--dsw-alias-bg-layer-1); border-bottom: 1px solid var(--dsw-alias-border-l1); cursor: pointer; }
.dsh-update-banner__viewport { padding: 6px 16px; }
.dsh-update-banner__text { display: inline-block; white-space: nowrap; color: var(--dsw-alias-label-primary); animation: dsh-update-banner-scroll 18s linear infinite; }
.dsh-update-banner:hover .dsh-update-banner__text { animation-play-state: paused; }
@keyframes dsh-update-banner-scroll { from { transform: translateX(100vw); } to { transform: translateX(-100%); } }
`;

    function UpdateBanner({ t }) {
      const [state, setState] = React.useState(null);
      const [phase, setPhase] = React.useState('idle'); // idle | upgrading
      const pollRef = React.useRef(null);
      const load = React.useCallback(() => {
        fetch('/api/dsh-update-banner')
          .then((response) => response.json())
          .then(setState)
          .catch(() => {});
      }, []);
      React.useEffect(() => {
        load();
        // The Host check is async; poll briefly so the banner appears without a refresh, then settle into the daily cycle.
        const warm = setInterval(load, 5000);
        const cool = setTimeout(() => clearInterval(warm), 60 * 1000);
        const timer = setInterval(load, 30 * 60 * 1000);
        return () => {
          clearInterval(warm);
          clearTimeout(cool);
          clearInterval(timer);
          if (pollRef.current !== null) clearInterval(pollRef.current);
        };
      }, [load]);
      const upgrade = React.useCallback(() => {
        if (phase !== 'idle') return;
        setPhase('upgrading');
        fetch('/api/dsh-update-banner', { method: 'POST' })
          .then((response) => response.json())
          .then((result) => {
            if (!result.ok) { setPhase('idle'); load(); return; }
            // The Host restarts shortly; poll until the upgraded DSH reports no update.
            let tries = 0;
            pollRef.current = setInterval(() => {
              tries += 1;
              load();
              if (tries >= 60 && pollRef.current !== null) { clearInterval(pollRef.current); pollRef.current = null; }
            }, 3000);
          })
          .catch(() => setPhase('idle'));
      }, [phase, load]);
      if (state === null || !state.hasUpdate) return null;
      const text = phase === 'upgrading'
        ? t('banner.upgrading', { latest: state.latest })
        : t('banner.text', { latest: state.latest, local: state.local });
      return h('div', {
        className: 'dsh-update-banner',
        role: 'button',
        'aria-label': t('banner.aria'),
        tabIndex: 0,
        onClick: upgrade,
        onKeyDown: (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); upgrade(); } },
      },
        h('style', null, CSS),
        h('div', { className: 'dsh-update-banner__viewport' },
          h('span', { className: 'dsh-update-banner__text' }, text)));
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-update-banner: dictionaries');
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay', id: 'dsh-update-banner', order: 100, locale: NS,
        }, UpdateBanner));
      },
    };
  },
});