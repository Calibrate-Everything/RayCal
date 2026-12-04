// Project page: theme toggle, demo player, web-video grid, lazy video playback, results chart, BibTeX copy.
(function () {
  'use strict';
  const V = 'assets/video/';

  // ---- theme ----
  const root = document.documentElement;
  document.getElementById('theme').addEventListener('click', () => {
    const next = root.dataset.theme === 'light' ? 'dark' : 'light';
    root.dataset.theme = next;
    try { localStorage.setItem('raycal-theme', next); } catch (e) {}
  });

  // ---- demo clips (rendered from real solves) ----
  const CLIPS = {
    distorted: [
      ['dist-c019-1', 'Non-radial shear', 'Fisheye with <b>non-radial shear</b>, a distortion outside common lens models (TartanAir V2).'],
      ['ta-erprot-0', 'Rotated panorama', 'A rotated <b>full 360&deg; &times; 180&deg; panorama</b>. Progressive Retracking adds tracks, in orange, in resampled pinhole views.'],
      ['dist-c023-1', 'Catadioptric', 'A <b>catadioptric camera</b> with a hyperbolic mirror: the image is a ring around a blind center (Replica).'],
      ['dist-c016-0', 'Multimodal fisheye', 'A fisheye whose <b>radial resolution rises and falls</b> across the image (TartanAir V2).'],
      ['dist-c013-0', 'Tangential fisheye', 'A fisheye with <b>strong tangential distortion</b> (Replica).'],
      ['dist-c009-0', 'Distorted pinhole', 'A pinhole camera with <b>strong radial and tangential distortion</b> (TartanAir V2).'],
      ['ta-fisheye-0', '180&deg; fisheye', 'A <b>180&deg; equisolid fisheye</b> in a supermarket (TartanAir V2).'],
      ['re-fisheye-0', '180&deg; fisheye, indoor', 'The same lens, moving freely through a <b>room</b> (Replica).'],
    ],
    real: [
      ['euroc-0', 'EuRoC', 'A <b>real pinhole camera</b> on a micro aerial vehicle (EuRoC MAV, Machine Hall 05).'],
      ['tumvi-0', 'TUM-VI', 'A <b>real handheld fisheye</b> (TUM-VI, Magistrale 3).'],
      ['kitti-pin-0', 'KITTI-360', 'A <b>real camera on a car</b> (KITTI-360, drive 0010).'],
    ],
    web: [
      ['wv-commons-07-n06-syn', 'Space Station', 'A <b>fisheye camera on the International Space Station</b> (NASA). Reprojection error 0.13 px.'],
      ['web-drone', 'FPV drone', 'An <b>FPV drone</b> flying over fields and forest (Pexels). Reprojection error 0.15 px.'],
      ['web-ski', 'Ski run', 'An <b>action camera on a ski run</b> (Pexels). Reprojection error 0.14 px.'],
    ],
  };
  const player = document.getElementById('player'), cap = document.getElementById('playercap'), chips = document.getElementById('chips');
  function play(key, html) {
    player.src = V + key + '.mp4'; player.poster = V + key + '.jpg'; cap.innerHTML = html;
    const p = player.play(); if (p) p.catch(() => {});
  }
  function showGroup(g, autoplay) {
    chips.innerHTML = '';
    CLIPS[g].forEach(([key, label, html], i) => {
      const b = document.createElement('button'); b.className = 'chip'; b.type = 'button'; b.innerHTML = label;
      b.setAttribute('aria-pressed', String(i === 0));
      b.addEventListener('click', () => {
        chips.querySelectorAll('.chip').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        play(key, html);
      });
      chips.appendChild(b);
    });
    const [key, , html] = CLIPS[g][0];
    if (autoplay) play(key, html); else { player.poster = V + key + '.jpg'; player.dataset.first = key; cap.innerHTML = html; }
  }
  document.querySelectorAll('.demo-tabs button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.demo-tabs button').forEach(x => x.setAttribute('aria-selected', String(x === b)));
    showGroup(b.dataset.group, true);
  }));
  showGroup('distorted', false);
  player.addEventListener('ended', () => {   // advance to the next clip of the group
    const all = [...chips.querySelectorAll('.chip')], i = all.findIndex(x => x.getAttribute('aria-pressed') === 'true');
    if (all.length) all[(i + 1) % all.length].click();
  });

  // ---- web videos ----
  const WILD = [
    ['wv-commons-07-n06-syn', 'International Space Station', 'NASA · fisheye', '0.13 px', '150°', true],
    ['web-drone', 'FPV drone over fields and forest', 'Pexels', '0.15 px', '127°'],
    ['wv-pexels-4913623-s0-syn', 'FPV flight along a river', 'Pexels', '0.18 px', '113°'],
    ['wv-pexels-15528796-s1-syn', 'FPV flight past a castle wall', 'Pexels', '0.15 px', '114°'],
    ['wv-pexels-20492686-s0-real', 'FPV flight through a ruin', 'Pexels', '0.29 px', '105°'],
    ['wv-nm-5772739-s1-syn', 'Zipline', 'Pexels', '0.14 px', '114°'],
    ['web-ski', 'Skiing through a forest', 'Pexels', '0.14 px', '101°'],
  ];
  const grid = document.getElementById('wildgrid');
  WILD.forEach(([key, title, src, rep, fov, feature]) => {
    const f = document.createElement('figure'); if (feature) f.className = 'feature';
    f.innerHTML = `<video class="lazy" data-src="${V}${key}.mp4" poster="${V}${key}.jpg" muted loop playsinline preload="none" aria-label="${title}"></video>` +
      `<figcaption><b>${title}</b><span class="mono">${src} · ${rep} · FoV ${fov}</span></figcaption>`;
    grid.appendChild(f);
  });

  // ---- lazy playback: load and play only while on screen ----
  const lazy = document.querySelectorAll('video.lazy');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(e => {
      const v = e.target;
      if (e.isIntersecting) {
        if (!v.src && v.dataset.src) v.src = v.dataset.src;
        const p = v.play(); if (p) p.catch(() => {});
      } else if (!v.paused) v.pause();
    }), { rootMargin: '120px 0px', threshold: 0.25 });
    lazy.forEach(v => io.observe(v));
    // Demo player: start the first clip when the section comes into view.
    new IntersectionObserver((es, obs) => es.forEach(e => {
      if (e.isIntersecting && player.dataset.first && !player.src) { play(player.dataset.first, cap.innerHTML); obs.disconnect(); }
    }), { threshold: 0.3 }).observe(player);
  } else {
    lazy.forEach(v => { v.src = v.dataset.src; v.controls = true; });
    if (player.dataset.first) player.src = V + player.dataset.first + '.mp4';
  }

  // ---- results chart: main-paper Table 2, mean angular error (deg) ----
  const DATA = [
    ['EuRoC', 'Pinhole · real', 0.13, 0.09, 'DroidCalib'],
    ['TUM-VI', 'Fisheye · real', 0.11, 0.48, 'DroidCalib'],
    ['KITTI-360', 'Pinhole · real', 0.59, 2.92, 'COLMAP'],
    ['TartanAir V2', 'Pinhole', 0.11, 0.10, 'DroidCalib'],
    ['TartanAir V2', 'Fisheye', 0.19, 0.36, 'DroidCalib'],
    ['TartanAir V2', 'ERP', 0.23, 38.9, 'UniK3D'],
    ['Replica', 'Pinhole', 0.04, 0.02, 'COLMAP'],
    ['Replica', 'Fisheye', 0.02, 0.15, 'PRaDA'],
    ['Replica', 'ERP', 0.07, 12.9, 'UniK3D'],
  ];
  const chart = document.getElementById('chart');
  if (chart) {
    const W = 900, L = 190, R = 70, rowH = 46, top = 28, H = top + DATA.length * rowH + 16;
    const lo = Math.log10(0.01), hi = Math.log10(100), x = v => L + (Math.log10(v) - lo) / (hi - lo) * (W - L - R);
    let s = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">`;
    [0.01, 0.1, 1, 10, 100].forEach(t => {
      s += `<line class="grid" x1="${x(t)}" x2="${x(t)}" y1="${top - 6}" y2="${H - 10}"/>` +
        `<text x="${x(t)}" y="${top - 12}" text-anchor="middle">${t}°</text>`;
    });
    DATA.forEach(([ds, cam, ours, base, name], i) => {
      const y = top + i * rowH + 6;
      s += `<text class="lab" x="${L - 12}" y="${y + 14}" text-anchor="end">${ds}</text>` +
        `<text x="${L - 12}" y="${y + 30}" text-anchor="end">${cam}</text>` +
        `<rect class="ours" x="${L}" y="${y + 2}" width="${Math.max(2, x(ours) - L)}" height="14" rx="3"/>` +
        `<text class="val" x="${x(ours) + 6}" y="${y + 14}">${ours}°</text>` +
        `<rect class="base" x="${L}" y="${y + 20}" width="${Math.max(2, x(base) - L)}" height="14" rx="3"/>` +
        `<text class="val" x="${x(base) + 6}" y="${y + 32}">${base}° ${name}</text>`;
    });
    chart.innerHTML = s + '</svg>';
    const key = document.createElement('p'); key.className = 'chartkey';
    key.innerHTML = '<span><i style="background:var(--accent)"></i>RayCal</span><span><i style="background:var(--base)"></i>Strongest baseline per column</span>';
    chart.after(key);
  }

  // ---- BibTeX copy ----
  const copy = document.getElementById('copybib');
  copy.addEventListener('click', () => {
    const text = document.getElementById('bib').textContent;
    const done = () => { copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = 'Copy'; }, 1500); };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, () => select());
    else select();
    function select() { const r = document.createRange(); r.selectNodeContents(document.getElementById('bib')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
  });
})();
