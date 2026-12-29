import {streamHero} from './hero-stream.js';

export function setupHero(root) {
  if (!root) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const tall = matchMedia(root.dataset.tall);
  const net = navigator.connection;
  const video = root.querySelector('.opening-scrub');
  const copy = root.querySelector('.opening-copy');
  const claims = [...copy.querySelectorAll('.opening-claims span')];
  const nav = document.querySelector('.section-nav');
  const initialAnchor = document.getElementById(location.hash.slice(1));
  // A direct anchor visit can smooth-scroll through the hero before settling.
  let pendingAnchor = initialAnchor && (root.compareDocumentPosition(initialAnchor) & Node.DOCUMENT_POSITION_FOLLOWING);
  let anchorScroll = scrollY;
  let active = false, tick = 0, lastClaim = -1, captionH = 0;
  let target = 0, position = 0, animator = 0, previous = 0;
  let clip = '', request = null, objectURL = null, retryAt = 0;

  function animate(now) {
    animator = 0;
    if (!active || !video.hasAttribute('src') || video.readyState < 2) return;
    // Ease video seeks, not the parallax: art position must track the scroll exactly.
    const dt = Math.min(60, now - (previous || now - 16));
    previous = now;
    position += (target - position) * (1 - Math.exp(-dt / 48));
    if (Math.abs(target - position) < .18) position = target;
    // During a cold download, never seek into a hole. Progress wakes us again.
    const available = video.buffered;
    if (!available.length) return;
    const frame = Math.min(Math.round(position), Math.round(available.end(available.length-1)*30)-1);
    if (frame < 0) return;
    // Aim at the middle of a frame, not the decoder-dependent boundary.
    const t = frame ? (frame + .5) / 30 : 0;
    if (!video.seeking && Math.abs(video.currentTime - t) > 1 / 90) video.currentTime = t;
    if (position !== target) wake();
    else previous = 0;
  }
  function wake() {
    if (!animator) animator = requestAnimationFrame(animate);
  }
  function showDecodedFrame() {
    video.toggleAttribute('data-drawn', active && target > 0 && video.currentTime > 0 && video.readyState >= 2);
  }
  video.addEventListener('loadeddata', wake);
  video.addEventListener('progress', wake);
  video.addEventListener('canplay', wake);
  video.addEventListener('seeked', () => { showDecodedFrame(); wake(); });

  function resetClip() {
    request?.abort();
    request = null;
    video.removeAttribute('data-drawn');
    if (video.hasAttribute('src')) {
      video.removeAttribute('src');
      video.load();
    }
    if (objectURL) URL.revokeObjectURL(objectURL);
    objectURL = null;
    position = previous = retryAt = 0;
  }
  // Buffer just the chosen five-second clip; no network range seek per wheel notch.
  async function loadClip() {
    if (request || objectURL || performance.now() < retryAt) return;
    const controller = new AbortController();
    request = controller;
    try {
      const response = await fetch(root.dataset.media + 'scroll-sphere-' + clip + '.mp4', {signal: controller.signal});
      if (!response.ok) throw Error(response.statusText);
      const attach = source => {
        if (!active || controller.signal.aborted) return;
        if (objectURL) URL.revokeObjectURL(objectURL);
        objectURL = URL.createObjectURL(source);
        video.preload = 'auto';
        video.src = objectURL;
        video.load();
      };
      if (clip.endsWith('-lite')) attach(await response.blob());
      else await streamHero(video, response, controller.signal, attach);
    } catch {
      if (!controller.signal.aborted) {
        resetClip();
        retryAt = performance.now() + 1500;
      }
    } finally {
      if (request === controller) request = null;
    }
  }

  function update() {
    tick = 0;
    if (!active) return;
    const rect = root.getBoundingClientRect();
    const navH = nav?.getBoundingClientRect().height ?? 0;
    // The translucent nav is still part of the visible scene. Only the
    // caption sequence needs to finish before the paper reaches the text.
    const travel = Math.max(1, rect.height + navH);
    const offset = Math.min(travel, Math.max(0, travel - rect.bottom));
    // The figure itself scrolls at -1px/px. Compensating with +.5px/px lets
    // the picture and caption rise at -.5px/px while the paper closes on them.
    root.style.setProperty('--hero-drift', offset * .5 + 'px');
    const gap = Math.max(10, Math.min(rect.width * .038, rect.height * .032, 34));
    const span = Math.max(1, rect.height - captionH - 2 * gap);
    const captionProgress = Math.min(1, offset / span);
    const i = Math.min(3, Math.floor(captionProgress * 4.15));
    if (i !== lastClaim) {
      claims.forEach((el, j) => {
        el.classList.toggle('current', j === i);
        el.classList.toggle('past', j < i);
      });
      lastClaim = i;
    }
    target = (offset / travel) * 148;
    if (!target) video.removeAttribute('data-drawn');
    // A user reversing the initial anchor scroll may never have crossed
    // the last visible pixel. Resume seeking on that return path, too.
    if (pendingAnchor) {
      if (rect.bottom <= 0 || scrollY < anchorScroll) pendingAnchor = false;
      anchorScroll = scrollY;
    }
    if (rect.bottom > 0) {
      if (!pendingAnchor && target && !video.hasAttribute('src')) void loadClip();
      if (!video.seeking) showDecodedFrame();
      wake();
    }
  }
  const schedule = () => { if (active && !tick) tick = requestAnimationFrame(update); };
  function configure() {
    active = !reduce.matches && !net?.saveData && !/^(slow-2g|2g)$/.test(net?.effectiveType || '');
    root.toggleAttribute('data-scrub', active);
    const next = active ? (tall.matches ? 'tall' : 'wide') + (net?.effectiveType === '3g' ? '-lite' : '') : '';
    if (clip !== next) {
      resetClip();
      clip = next;
    }
    if (!active) {
      root.style.removeProperty('--hero-drift');
      target = 0;
      cancelAnimationFrame(animator);
      animator = 0;
    } else measureCaption();
  }
  function measureCaption() {
    captionH = copy.offsetHeight;
    schedule();
  }
  new ResizeObserver(measureCaption).observe(copy);
  reduce.addEventListener('change', configure);
  tall.addEventListener('change', configure);
  net?.addEventListener('change', configure);
  addEventListener('resize', schedule);
  addEventListener('scroll', schedule, {passive: true});
  configure();
}
