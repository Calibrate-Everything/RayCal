import type Hls from 'hls.js';

type Transport = 'pending' | 'native' | 'hls' | 'mp4';
type Playback = {
  transport: Transport;
  preview: boolean;
  engine?: Hls;
  recovered?: boolean;
  playing?: boolean;
};

function network() {
  return (navigator as Navigator & {
    connection?: EventTarget & { saveData?: boolean; effectiveType?: string };
  }).connection;
}

// Only a settled, sufficiently visible center slide may auto-preview. All
// source selection is deferred until that preview or an explicit Play click.
export function installClips() {
  const els = [...document.querySelectorAll<HTMLElement>('.clip[data-hls]')];
  const railClips = els.filter(el => el.closest('.rail'));
  const sessions = new Map<HTMLElement, Playback>();
  const video = (el: HTMLElement) => el.querySelector('video')!;
  const button = (el: HTMLElement) => el.querySelector('button')!;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const reducedData = matchMedia('(prefers-reduced-data: reduce)');
  const saveData = () => reducedData.matches || network()?.saveData;
  const conserve = () => motion.matches || saveData();
  let selected: HTMLElement | null = null;
  let timer = 0;

  function reset(el: HTMLElement) {
    const session = sessions.get(el);
    if (!session) return;
    sessions.delete(el); // Invalidate pending imports and callbacks before detaching.
    const v = video(el);
    v.pause();
    session.engine?.destroy();
    if (v.hasAttribute('src')) { v.removeAttribute('src'); v.load() }
    delete v.dataset.preview;
    v.hidden = true;
    button(el).hidden = false;
    const menu = qualityMenu(el);
    if (menu) menu.hidden = true;
  }

  // Every film (data-quality="top") starts at its highest tier. The overview also has a quality menu
  // that, under hls.js, offers a manual choice next to automatic switching. Native HLS and the MP4
  // fallback keep the menu hidden.
  function qualityMenu(el: HTMLElement) {
    const next = el.nextElementSibling;
    return next instanceof HTMLElement && next.matches('.clip-quality') ? next : null;
  }

  function offerQualities(el: HTMLElement, hls: Hls, levels: {height: number}[]) {
    const menu = qualityMenu(el);
    const select = menu?.querySelector('select');
    if (!menu || !select) return;
    const order = levels.map((level, i) => ({i, height: level.height})).sort((a, b) => b.height - a.height);
    select.replaceChildren(new Option('Auto', 'auto'), ...order.map(({i, height}) => new Option(height + 'p', String(i))));
    select.value = 'auto';
    select.onchange = () => { hls.currentLevel = select.value === 'auto' ? -1 : Number(select.value) };
    menu.hidden = false;
  }

  function play(el: HTMLElement, session: Playback) {
    const v = video(el);
    void v.play().catch(error => {
      if (sessions.get(el) !== session) return;
      if (error.name === 'NotAllowedError') {
        reset(el);
        if (!session.preview) button(el).focus({preventScroll: true});
      } else if (error.name === 'NotSupportedError' && session.transport === 'native') {
        fallback(el, session);
      }
    });
  }

  function fallback(el: HTMLElement, session: Playback) {
    if (sessions.get(el) !== session || session.transport === 'mp4') return;
    const v = video(el);
    const menu = qualityMenu(el);
    if (menu) { menu.hidden = true; const select = menu.querySelector('select'); if (select) select.onchange = null; }
    const time = v.currentTime;
    const resume = !session.playing || !v.paused;
    session.transport = 'mp4';
    session.engine?.destroy();
    session.engine = undefined;
    const variants = JSON.parse(el.dataset.sources!) as {w: number; url: string}[];
    const slow = /^(slow-2g|2g|3g)$/.test(network()?.effectiveType || '');
    const top = el.dataset.quality === 'top';
    const width = saveData() || slow || (innerWidth <= 760 && !top) ? 0 : top ? Infinity : el.clientWidth * Math.min(devicePixelRatio, 2);
    v.src = (variants.find(x => x.w >= width) || variants.at(-1)!).url;
    if (time > 0) v.currentTime = time;
    if (resume) play(el, session);
  }

  async function start(el: HTMLElement, preview: boolean) {
    const v = video(el), b = button(el);
    const previous = sessions.get(el);
    if (previous) reset(el);
    const session: Playback = {transport: 'pending', preview};
    sessions.set(el, session);
    v.dataset.preview = String(preview);
    v.defaultMuted = preview;
    v.muted = preview;
    b.hidden = true;
    v.hidden = false;
    if (!preview) v.focus({preventScroll: true});

    const source = el.dataset.hls!;
    const nativeHls = v.canPlayType('application/vnd.apple.mpegurl');
    // Safari/WebKit gets its native player even with MSE present. Chromium on
    // macOS can also report "maybe" for HLS; use MSE where available there.
    if (nativeHls && ('webkitShowPlaybackTargetPicker' in v || !('MediaSource' in window))) {
      session.transport = 'native';
      v.src = source;
      play(el, session);
      return;
    }
    if (!('MediaSource' in window) && !('ManagedMediaSource' in window)) {
      fallback(el, session);
      return;
    }

    try {
      const {default: HlsClient} = await import('hls.js');
      if (sessions.get(el) !== session) return;
      if (!HlsClient.isSupported()) { fallback(el, session); return }
      const top = el.dataset.quality === 'top';
      // This is a start preference, not a manual lock. Let measured throughput
      // take over; don't spend the first segment probing HD on a known slow link.
      const preferHD = top && !saveData() && !/^(slow-2g|2g|3g)$/.test(network()?.effectiveType || '');
      const hls = new HlsClient({
        // Films start at their highest tier rather than one matched to the player's size.
        capLevelToPlayerSize: !saveData() && !top,
        ...(preferHD ? {abrEwmaDefaultEstimate: 8_000_000} : {}),
        backBufferLength: 20,
        // Avoid prefetching an entire short demo, and let bandwidth changes
        // affect the next few downloads instead of a deeply buffered stream.
        maxBufferLength: 8,
        maxMaxBufferLength: 10,
      });
      session.transport = 'hls';
      session.engine = hls;
      hls.on(HlsClient.Events.ERROR, (_event, data) => {
        if (!data.fatal || sessions.get(el) !== session || session.engine !== hls) return;
        if (data.type === HlsClient.ErrorTypes.MEDIA_ERROR && !session.recovered && v.error) {
          session.recovered = true;
          const resume = !session.playing || !v.paused;
          hls.recoverMediaError();
          if (resume) play(el, session);
        } else {
          fallback(el, session);
        }
      });
      if (top) {
        hls.on(HlsClient.Events.MANIFEST_PARSED, (_event, data) => {
          if (sessions.get(el) !== session || session.engine !== hls) return;
          if (preferHD) hls.startLevel = data.levels.length - 1;
          offerQualities(el, hls, data.levels);
        });
      }
      hls.attachMedia(v);
      hls.loadSource(source);
      if (saveData()) hls.autoLevelCapping = 0;
      play(el, session);
    } catch {
      fallback(el, session);
    }
  }

  function clear() {
    if (selected) { reset(selected); selected = null }
  }

  function schedule() {
    if (!timer) timer = window.setTimeout(() => { timer = 0; sync() }, 120);
  }

  function otherVideoPlaying() {
    return [...document.querySelectorAll('video')].some(v => !v.paused && !v.ended && !v.closest('.rail'));
  }

  function sync() {
    let winner: HTMLElement | null = null, score = Infinity;
    if (!document.hidden) for (const el of railClips) {
      const r = el.getBoundingClientRect(), rail = el.closest('.rail')!.getBoundingClientRect();
      if (Math.abs(r.left + r.right - rail.left - rail.right) > 4 || !r.height) continue;
      if (Math.min(innerHeight, r.bottom) - Math.max(0, r.top) < Math.min(innerHeight, r.height) * .45) continue;
      const distance = Math.abs((r.top + r.bottom - innerHeight) / 2);
      if (distance < score) { winner = el; score = distance }
    }
    if (winner === selected) return;
    clear();
    if (!winner || conserve() || otherVideoPlaying()) return;
    selected = winner;
    void start(winner, true);
  }

  const observer = new IntersectionObserver(entries => {
    for (const e of entries) {
      const el = e.target as HTMLElement;
      if (e.isIntersecting || video(el) === document.pictureInPictureElement || video(el) === document.fullscreenElement) continue;
      if (selected === el) clear(); else reset(el);
    }
    schedule();
  }, {threshold: [0, .65, 1]});

  for (const el of els) {
    const b = button(el), v = video(el);
    b.onclick = () => {
      if (selected !== el) clear();
      if (railClips.includes(el)) selected = el;
      void start(el, false);
    };
    v.addEventListener('playing', () => {
      const session = sessions.get(el);
      if (session) session.playing = true;
    });
    v.addEventListener('error', () => {
      const session = sessions.get(el);
      if (session?.transport === 'native') fallback(el, session);
      else if (session?.transport === 'mp4') reset(el);
    });
    v.addEventListener('ended', () => {
      if (!v.ended || selected !== el || !sessions.get(el)?.preview || !v.muted ||
          document.hidden || conserve() || document.fullscreenElement || document.pictureInPictureElement) return;
      const rail = el.closest<HTMLElement>('.rail');
      if (!rail || rail.matches(':active') || rail.classList.contains('dragging')) return;
      const r = el.getBoundingClientRect(), t = rail.getBoundingClientRect();
      if (Math.abs(r.left + r.right - t.left - t.right) > 4 ||
          Math.min(innerHeight, r.bottom) - Math.max(0, r.top) < Math.min(innerHeight, r.height) * .45) return;
      const next = rail.closest('.filmstrip')?.querySelector<HTMLButtonElement>('[data-next]');
      if (next && !next.disabled) next.click();
    });
    v.addEventListener('play', () => {
      if (!sessions.has(el)) return;
      document.querySelectorAll('video').forEach(other => { if (other !== v) other.pause() });
    });
    observer.observe(el);
  }

  document.addEventListener('scroll', schedule, {capture: true, passive: true});
  addEventListener('resize', schedule);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && selected && sessions.get(selected)?.preview) clear();
    else schedule();
  });
  document.addEventListener('play', event => {
    if (selected && event.target !== video(selected) && sessions.get(selected)?.preview) clear();
    schedule();
  }, true);
  for (const event of ['pause', 'ended']) document.addEventListener(event, schedule, true);
  function preferenceChanged() {
    if (conserve() && selected && sessions.get(selected)?.preview) clear();
    for (const session of sessions.values()) {
      if (!session.engine) continue;
      session.engine.capLevelToPlayerSize = !saveData();
      if (saveData()) session.engine.autoLevelCapping = 0;
    }
    schedule();
  }
  motion.addEventListener('change', preferenceChanged);
  reducedData.addEventListener('change', preferenceChanged);
  network()?.addEventListener('change', preferenceChanged);
  addEventListener('pagehide', () => {
    clear();
    for (const el of sessions.keys()) reset(el);
    window.clearTimeout(timer);
    timer = 0;
  });
  addEventListener('pageshow', schedule);
  schedule();
}
