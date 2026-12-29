import {baselinePapers} from '../../src/lib/baseline-papers.js';
// Project page: navigation, theme, demo theater, web-video grid, lazy playback, results chart, BibTeX copy.
(function () {
  'use strict';
  const V = 'assets/video/';
  const STATIC = /[?&]static\b/.test(location.search);   // screenshot check: show posters instead of playing
  if (STATIC) document.documentElement.classList.add('static');
  const ONLY = (location.search.match(/[?&]only=([\w-]+)/) || [])[1];   // screenshot check: show one section
  if (STATIC && ONLY) document.querySelectorAll('header.scrolly, section').forEach(x => { if (x.id !== ONLY) x.style.display = 'none'; });

  // ---- navigation: transparent over the hero, solid below it ----
  const nav = document.querySelector('.topnav');
  const scrolly = document.querySelector('.scrolly');
  const onScroll = () => nav.classList.toggle('solid', window.scrollY > (scrolly ? scrolly.offsetHeight - window.innerHeight * 1.05 : window.innerHeight * 0.55));
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();

  // ---- theme ----
  const root = document.documentElement;
  document.getElementById('theme').addEventListener('click', () => {
    const next = root.dataset.theme === 'light' ? 'dark' : 'light';
    root.dataset.theme = next;
    try { localStorage.setItem('raycal-theme', next); } catch (e) {}
  });

  // ---- demo theater: clips rendered from real solves ----
  const CLIPS = {
    distorted: [
      ['dist-c019-1', 'Non-radial shear', 'Fisheye, TartanAir V2', 'Fisheye with <b>non-radial shear</b>, a distortion outside common lens models.'],
      ['ta-erprot-0', 'Rotated 360° panorama', 'Equirectangular, TartanAir V2', 'A rotated <b>full 360&deg; &times; 180&deg; panorama</b>. Retracking adds tracks, in orange, in resampled pinhole views.'],
      ['dist-c023-1', 'Catadioptric', 'Hyperbolic mirror, Replica', 'A <b>catadioptric camera</b>: the image is a ring around a blind center.'],
      ['dist-c016-0', 'Multimodal fisheye', 'Fisheye, TartanAir V2', 'A fisheye whose <b>radial resolution rises and falls</b> across the image.'],
      ['dist-c013-0', 'Tangential fisheye', 'Fisheye, Replica', 'A fisheye with <b>strong tangential distortion</b>.'],
      ['dist-c009-0', 'Distorted pinhole', 'Radial + tangential, TartanAir V2', 'A pinhole camera with <b>strong radial and tangential distortion</b>.'],
      ['ta-fisheye-0', '180° fisheye', 'Equisolid, TartanAir V2', 'A <b>180&deg; equisolid fisheye</b> in a supermarket.'],
      ['re-fisheye-0', '180° fisheye, indoor', 'Equisolid, Replica', 'The same lens, moving freely through a <b>room</b>.'],
    ],
    real: [
      ['euroc-0', 'EuRoC MAV', 'Real pinhole, drone', 'A <b>real pinhole camera</b> on a micro aerial vehicle (EuRoC, Machine Hall 05).'],
      ['tumvi-0', 'TUM-VI', 'Real fisheye, handheld', 'A <b>real handheld fisheye</b> (TUM-VI, Magistrale 3).'],
      ['kitti-pin-0', 'KITTI-360', 'Real pinhole, car', 'A <b>real camera on a car</b> (KITTI-360, drive 0010).'],
    ],
  };
  const player = document.getElementById('player'), cap = document.getElementById('playercap'), list = document.getElementById('chips');
  let started = false;
  function select(item, autoplay) {
    list.querySelectorAll('.item').forEach(x => x.setAttribute('aria-pressed', String(x === item)));
    const k = item.dataset.key; cap.innerHTML = item.dataset.cap;
    player.poster = V + k + '.jpg';
    if (STATIC) return;
    if (autoplay) { player.src = V + k + '.mp4'; const p = player.play(); if (p) p.catch(() => {}); }
    else player.dataset.pending = k;
  }
  function showGroup(g, autoplay) {
    list.innerHTML = '';
    CLIPS[g].forEach(([key, title, sub, html]) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'item'; b.setAttribute('role', 'listitem');
      b.dataset.key = key; b.dataset.cap = html;
      b.innerHTML = `<img src="${V}${key}.jpg" alt="" loading="lazy"><span><b>${title}</b><small>${sub}</small></span>`;
      b.addEventListener('click', () => select(b, true));
      list.appendChild(b);
    });
    select(list.firstElementChild, autoplay);
  }
  document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.tabs button').forEach(x => x.setAttribute('aria-selected', String(x === b)));
    showGroup(b.dataset.group, true);
  }));
  showGroup('distorted', false);
  player.addEventListener('ended', () => {
    const items = [...list.querySelectorAll('.item')], i = items.findIndex(x => x.getAttribute('aria-pressed') === 'true');
    if (items.length) select(items[(i + 1) % items.length], true);
  });

  // ---- web videos ----
  const WILD = [
    ['wv-commons-07-n06-syn', 'International Space Station', 'NASA · 0.13 px · FoV 150°', true],
    ['web-drone', 'FPV drone over fields', 'Pexels · 0.15 px · 127°'],
    ['wv-pexels-4913623-s0-syn', 'FPV along a river', 'Pexels · 0.18 px · 113°'],
    ['wv-pexels-15528796-s1-syn', 'FPV past a castle wall', 'Pexels · 0.15 px · 114°'],
    ['wv-pexels-20492686-s0-real', 'FPV through a ruin', 'Pexels · 0.29 px · 105°'],
    ['wv-nm-5772739-s1-syn', 'Zipline', 'Pexels · 0.14 px · 114°'],
    ['web-ski', 'Ski run in a forest', 'Pexels · 0.14 px · 101°'],
  ];
  const grid = document.getElementById('wildgrid');
  WILD.forEach(([key, title, meta, big]) => {
    const t = document.createElement('figure'); t.className = 'tile' + (big ? ' big' : '');
    t.innerHTML = `<video class="lazy" data-src="${V}${key}.mp4" poster="${V}${key}.jpg" muted loop playsinline controls preload="none" aria-label="${title}"></video>` +
      `<figcaption class="cap"><b>${title}</b><span>${meta}</span></figcaption>`;
    grid.appendChild(t);
  });

  // ---- playback: load and play only while on screen ----
  if (STATIC) {
    document.querySelectorAll('video').forEach(v => {
      const img = document.createElement('img'); img.src = v.getAttribute('poster') || ''; img.className = v.className; img.alt = '';
      img.style.cssText = 'width:100%;object-fit:cover;aspect-ratio:16/9'; v.replaceWith(img);
    });
  } else if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(e => {
      const v = e.target;
      if (e.isIntersecting) { if (!v.src && v.dataset.src) v.src = v.dataset.src; const p = v.play(); if (p) p.catch(() => {}); }
      else if (!v.paused) v.pause();
    }), { rootMargin: '150px 0px', threshold: 0.2 });
    document.querySelectorAll('video.lazy').forEach(v => io.observe(v));
    new IntersectionObserver((es, obs) => es.forEach(e => {
      if (e.isIntersecting && !started && player.dataset.pending) { started = true; player.src = V + player.dataset.pending + '.mp4'; const p = player.play(); if (p) p.catch(() => {}); obs.disconnect(); }
    }), { threshold: 0.35 }).observe(player);
  } else {
    document.querySelectorAll('video.lazy').forEach(v => { v.src = v.dataset.src; v.controls = true; });
  }

  // ---- results charts: main-paper Tables 2 and 3, mean angular error (deg) of RayCal vs the strongest baseline ----
  // Baseline entries: [mean, name, failure %]; 'F' = every baseline fails or is unsupported.
  const CHARTS = {
    dist: { lede: 'Distortion study: 16 strongly distorted cameras, 54 videos each (Table 3). Mean angular error of RayCal and of the strongest of four baselines per camera, on log scale; failure rates in brackets. Shear, rotated-panorama and catadioptric cameras defeat every baseline.',
      rows: [
        ['Pinhole', 'radial', 0.12, [0.23, 'COLMAP', 2]], ['Pinhole', 'tangential', 0.12, [0.22, 'COLMAP', 2]], ['Pinhole', 'radial + tangential', 0.15, [0.20, 'COLMAP', 2]],
        ['Fisheye', 'radial', 0.23, [0.30, 'DroidCalib', 0]], ['Fisheye', 'tangential', 0.24, [2.70, 'DroidCalib', 47]], ['Fisheye', 'radial + tangential', 0.17, [1.35, 'DroidCalib', 0]],
        ['Fisheye', 'multimodal density', 1.31, [3.74, 'PRaDA', 93]], ['Fisheye', 'non-radial shear', 0.33, 'F'],
        ['ERP', 'rotated', 0.16, 'F'], ['Catadioptric', 'hyperbolic mirror', 0.18, [1.11, 'PRaDA', 69]]] },
    main: { lede: 'Standard cameras on real and synthetic benchmarks (Table 2). Mean angular error of RayCal and of the strongest of eight baselines per column, on log scale. Parametric methods stay competitive on pinhole cameras; the gap opens on fisheye and panoramic cameras.',
      rows: [
        ['EuRoC', 'pinhole, real', 0.13, [0.09, 'DroidCalib']], ['TUM-VI', 'fisheye, real', 0.11, [0.48, 'DroidCalib']], ['KITTI-360', 'pinhole, real', 0.59, [2.92, 'COLMAP']],
        ['TartanAir V2', 'pinhole', 0.11, [0.10, 'DroidCalib']], ['TartanAir V2', 'fisheye', 0.19, [0.36, 'DroidCalib']], ['TartanAir V2', 'ERP', 0.23, [38.9, 'UniK3D']],
        ['Replica', 'pinhole', 0.04, [0.02, 'COLMAP']], ['Replica', 'fisheye', 0.02, [0.15, 'PRaDA']], ['Replica', 'ERP', 0.07, [12.9, 'UniK3D']]] },
  };
  const chart = document.getElementById('chart'), lede = document.getElementById('chartlede');
  const fmt = v => v >= 10 ? v.toFixed(1) : v.toFixed(2);
  function drawChart(key) {
    const C = CHARTS[key], W = 760, L = 150, R = 150, rowH = 42, top = 30, H = top + C.rows.length * rowH + 6;
    const lo = Math.log10(0.01), hi = Math.log10(100), x = v => L + (Math.log10(v) - lo) / (hi - lo) * (W - L - R);
    let s = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">`;
    [0.01, 0.1, 1, 10, 100].forEach(t => { s += `<line class="grid" x1="${x(t)}" x2="${x(t)}" y1="${top - 8}" y2="${H - 4}"/><text x="${x(t)}" y="${top - 14}" text-anchor="middle">${t}°</text>`; });
    C.rows.forEach(([cam, sub, ours, base], i) => {
      const y = top + i * rowH + 3;
      s += `<text class="lab" x="${L - 12}" y="${y + 14}" text-anchor="end">${cam}</text><text x="${L - 12}" y="${y + 30}" text-anchor="end">${sub}</text>` +
        `<rect class="ours" x="${L}" y="${y + 3}" width="${Math.max(3, x(ours) - L)}" height="13" rx="4"/><text class="val" x="${x(ours) + 7}" y="${y + 14}">${fmt(ours)}°</text>`;
      if (base === 'F') {
        s += `<rect class="fail" x="${L}" y="${y + 20}" width="${x(100) - L}" height="13" rx="4"/><text class="val failtxt" x="${x(100) + 7}" y="${y + 31}">all baselines fail</text>`;
      } else {
        const [bv, bn, bf] = base, f = bf ? ` (${bf}% fail)` : '';
        s += `<rect class="base" x="${L}" y="${y + 20}" width="${Math.max(3, x(bv) - L)}" height="13" rx="4"/><text class="val" x="${x(bv) + 7}" y="${y + 31}">${fmt(bv)}° <a href="${baselinePapers.get(bn)}" text-decoration="underline">${bn}</a>${f}</text>`;
      }
    });
    chart.innerHTML = s + '</svg><p class="chartkey"><span><i style="background:var(--accent)"></i>RayCal</span><span><i style="background:var(--base)"></i>Strongest baseline</span><span><i class="failkey"></i>All baselines fail or unsupported</span></p>';
    lede.textContent = C.lede;
  }
  if (chart) {
    document.querySelectorAll('[data-chart]').forEach(b => b.addEventListener('click', () => {
      document.querySelectorAll('[data-chart]').forEach(x => x.setAttribute('aria-selected', String(x === b))); drawChart(b.dataset.chart);
    }));
    drawChart('dist');
  }

  // ---- scroll-driven hero: frames of the ray sphere follow the scroll, the claims slide in turn ----
  const NFR = 149, canvas = document.getElementById('herocanvas');
  if (canvas && scrolly) {
    const ctx = canvas.getContext('2d'), frames = new Array(NFR), slog = [...document.querySelectorAll('.slogan .s')];
    const center = document.querySelector('.herocenter'), cue = document.querySelector('.scrollcue'), bar = document.getElementById('progressbar');
    let want = 0, drawn = -1;
    const src = k => `assets/hero/f${String(k + 1).padStart(3, '0')}.jpg`;
    const load = k => { if (frames[k]) return; const im = new Image(); im.onload = () => { if (k === want || drawn < 0) draw(); }; im.src = src(k); frames[k] = im; };
    function size() { const r = devicePixelRatio || 1; canvas.width = Math.round(innerWidth * r); canvas.height = Math.round(innerHeight * r); drawn = -1; draw(); }
    function draw() {
      let k = want; while (k > 0 && !(frames[k] && frames[k].complete && frames[k].naturalWidth)) k--;   // nearest loaded frame
      const im = frames[k]; if (!im || !im.complete || !im.naturalWidth || k === drawn) return;
      const W = canvas.width, H = canvas.height, sc = Math.max(W / im.naturalWidth, H / im.naturalHeight);
      const w = im.naturalWidth * sc, h = im.naturalHeight * sc; ctx.drawImage(im, (W - w) / 2, (H - h) / 2, w, h); drawn = k;
    }
    function update() {
      const span = scrolly.offsetHeight - innerHeight, fp = (location.search.match(/[?&]p=([\d.]+)/) || [])[1];   // p=: screenshot check of a scroll position
      const p = STATIC && fp ? +fp : (span > 0 ? Math.min(1, Math.max(0, (scrollY - scrolly.offsetTop) / span)) : 0);
      want = Math.min(NFR - 1, Math.round(p * (NFR - 1))); load(want); draw();
      const idx = Math.min(slog.length - 1, Math.floor(p * slog.length * 1.08));
      slog.forEach((x, i) => { x.classList.toggle('on', i === idx); x.classList.toggle('past', i < idx); });
      const out = Math.min(1, Math.max(0, (p - 0.86) / 0.14));          // fade the claims out at the end of the hero
      center.style.opacity = String(1 - out); center.style.transform = `translateY(${-40 * out}px)`;
      cue.style.opacity = String(Math.max(0, 1 - p * 6));
      const doc = document.documentElement, q = scrollY / Math.max(1, doc.scrollHeight - innerHeight); bar.style.transform = `scaleX(${q})`;
    }
    addEventListener('resize', size); addEventListener('scroll', () => requestAnimationFrame(update), { passive: true });
    load(0); size(); update();
    // load every frame in the background, nearest to the start first
    let n = 1; const more = () => { for (let c = 0; c < 6 && n < NFR; c++, n++) load(n); if (n < NFR) setTimeout(more, 60); };
    setTimeout(more, 300);
  }

  // ---- reveal on scroll ----
  const rv = document.querySelectorAll('main .head, .paperhead .container, main .theater, main .bento .tile, main .framed, main .chart, main .ablate, main .deck, main .paper, main .controls, .bigstat .container, .statrow .stat');
  if ('IntersectionObserver' in window && !STATIC) {
    rv.forEach(el => el.classList.add('reveal'));
    const ro = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); ro.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    rv.forEach(el => ro.observe(el));
  }

  // ---- method deck: tabs, arrows, keyboard ----
  const deck = document.getElementById('deck');
  if (deck) {
    const tabs = [...deck.querySelectorAll('.decktabs button')], slides = [...deck.querySelectorAll('.slide')], pos = document.getElementById('deckpos');
    let cur = 0;
    const show = k => {
      cur = (k + slides.length) % slides.length;
      slides.forEach((x, i) => { x.hidden = i !== cur; if (i !== cur) x.querySelectorAll('video').forEach(v => v.pause()); });
      tabs.forEach((t, i) => t.setAttribute('aria-selected', String(i === cur)));
      pos.textContent = `${cur + 1} of ${slides.length} · ${slides[cur].dataset.title}`;
    };
    tabs.forEach((t, i) => t.addEventListener('click', () => show(i)));
    document.getElementById('prev').addEventListener('click', () => show(cur - 1));
    document.getElementById('next').addEventListener('click', () => show(cur + 1));
    deck.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') show(cur - 1); if (e.key === 'ArrowRight') show(cur + 1); });
    const m = location.search.match(/[?&]slide=(\d+)/); show(m ? +m[1] : 0);
  }

  // ---- BibTeX copy ----
  const copy = document.getElementById('copybib');
  copy.addEventListener('click', () => {
    const code = document.getElementById('bib'), done = () => { copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = 'Copy'; }, 1500); };
    const pick = () => { const r = document.createRange(); r.selectNodeContents(code); const s = getSelection(); s.removeAllRanges(); s.addRange(r); };
    if (navigator.clipboard) navigator.clipboard.writeText(code.textContent).then(done, pick); else pick();
  });
})();
