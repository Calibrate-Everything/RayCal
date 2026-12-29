import {baselinePapers} from './baseline-papers.js';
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
    const table=document.createElement('table');table.className='mobile-chart';
    table.innerHTML='<thead><tr><th>Camera</th><th>RayCal</th><th>Best baseline</th></tr></thead><tbody>'+C.rows.map(([cam,sub,ours,base])=>`<tr><td>${cam}<br><small>${sub}</small></td><td>${fmt(ours)}°</td><td>${base==='F'?'No successful baseline':fmt(base[0])+'° · <a href="'+baselinePapers.get(base[1])+'">'+base[1]+'</a>'+(base[2]?' ('+base[2]+'% fail)':'')}</td></tr>`).join('')+'</tbody>';chart.append(table);
    lede.textContent = C.lede;
  }
  if (chart) {
    document.querySelectorAll('[data-chart]').forEach(b => b.addEventListener('click', () => {
      document.querySelectorAll('[data-chart]').forEach(x => x.setAttribute('aria-selected', String(x === b))); drawChart(b.dataset.chart);
    }));
    drawChart('dist');
  }

