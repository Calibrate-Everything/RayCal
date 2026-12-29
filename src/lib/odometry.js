// Downstream visual odometry: cumulative curves, a per-group table and a
// trajectory viewer. Data: public/vo/summary.json and public/vo/groups/<id>.json.
import {installPanelTabs} from './site/panel-tabs';
import {setBrandText} from './brand.js';

const NS = 'http://www.w3.org/2000/svg';
const HEAD = ['gt', 'target', 'ours'];
const BASELINES = ['colmap', 'gensfm', 'droidcalib', 'prada', 'geocalib', 'anycalib', 'wildcamera', 'unik3d'];
const INK = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const LO = 0.0005, HI = 0.2;
const TICKS = [0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2];
const MAJOR = [0.001, 0.01, 0.1];
let uid = 0;

const sig = (v, n = 2) => String(Number(v.toPrecision(n)));
const pct = v => sig(v * 100) + '%';
// Fixed two significant digits for aligned table and read-out values.
const pct2 = v => (v * 100).toPrecision(2) + '%';
const el = (tag, attrs = {}, text) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text != null) node.textContent = text;
  return node;
};
const svgEl = (tag, attrs = {}) => {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
};
const kindClass = key => key === 'ours' ? 'ours' : key === 'gt' ? 'gt' : key === 'target' ? 'target' : 'base';

// A stop at distance u samples the cyclic palette at u - time. The
// increasing direction is chart X for the CDF and path length for tracks.
function inkGradient(defs, offsets, coords = {}) {
  const id = 'vo-ink-' + (++uid);
  const grad = svgEl('linearGradient', {id, gradientUnits:'userSpaceOnUse', ...coords});
  offsets.forEach((u,i) => {
    const index = Math.round(u*INK.length) % INK.length;
    grad.append(svgEl('stop', {offset:i/(offsets.length-1), class:'raycal-stop',
      style:`stop-color:var(--ink-${INK[index]});--phase:${u-1}`}));
  });
  defs.append(grad);
  return grad;
}

// Legend keys use the same right-moving CSS ribbon as the quantitative bars.
function swatch(key) {
  if (key === 'ours') return el('span', {class:'vo-swatch m-ours raycal-series','aria-hidden':'true'});
  const s = svgEl('svg', {class: 'vo-swatch m-' + key, viewBox: '0 0 24 10', 'aria-hidden': 'true', focusable: 'false'});
  const line = {x1: 2, x2: 22, y1: 5, y2: 5};
  if (key === 'gtpath') {
    s.append(svgEl('line', {...line, class: 'vo-gtpath'}));
  } else {
    s.append(svgEl('line', {...line, class: 'vo-line vo-' + kindClass(key)}));
  }
  return s;
}

export function installOdometry(root) {
  const base = root.dataset.base;
  const state = {summary: null, hidden: new Set(), group: {}, clip: {}};
  const groupCache = new Map();
  const vo = root.querySelector('.vo');
  const live = root.querySelector('[data-vo-live]');
  let active = vo.querySelector('[role=tabpanel]:not([hidden])');

  const label = (key, section) => key === 'gt' && section.id === 'real'
    ? 'Official calibration (target-based)' : state.summary.methods[key]?.label ?? key;

  function order(group) {
    const keys = Object.keys(group.methods);
    const med = k => group.methods[k].median ?? Infinity;
    return [...HEAD.filter(k => keys.includes(k)),
      ...keys.filter(k => !HEAD.includes(k)).sort((a, b) => med(a) - med(b) || BASELINES.indexOf(a) - BASELINES.indexOf(b))];
  }
  // Painting order: baselines below, the reference curves, then RayCal on top.
  const paintOrder = keys => [...keys.filter(k => !HEAD.includes(k)), ...['target', 'gt', 'ours'].filter(k => keys.includes(k))];

  const sectionOf = panel => state.summary.sections.find(s => s.id === panel.dataset.voSection);
  const groupOf = section => section.groups.find(g => g.id === state.group[section.id]) ?? section.groups[0];

  function fetchGroup(id) {
    if (!groupCache.has(id)) {
      groupCache.set(id, fetch(base + 'vo/groups/' + id + '.json').then(r => {
        if (!r.ok) throw Error('vo/groups/' + id + '.json');
        return r.json();
      }).catch(e => { groupCache.delete(id); throw e; }));
    }
    return groupCache.get(id);
  }

  const reduce = matchMedia('(prefers-reduced-motion:reduce)');
  const viewers = new Map(), timelines = new Map();
  let play = !reduce.matches, serial = 0;
  const cycleMs = 9000;
  const fineHover = matchMedia('(hover:hover)');
  const cycleButtons = vo.querySelectorAll('[data-vo-cycle]');
  const setCycle = on => {
    play = on;
    for (const button of cycleButtons) {
      button.setAttribute('aria-checked', String(on));
      button.querySelector('.md-switch-state').textContent = on ? 'On' : 'Off';
    }
    wake();
  };
  // Preserve layer order when a hidden series is added back. Detaching the
  // path also stops the browser projecting/painting hidden curves.
  const stashed = new WeakMap();
  function syncVisibility(panel) {
    const old=stashed.get(panel) || [];
    for (const [pin,g] of old) if (pin.isConnected) pin.replaceWith(g);
    const saved=[];
    for (const g of panel.querySelectorAll('.vo-series')) if(state.hidden.has(g.dataset.key)) {
      g.classList.remove('is-dim');
      const pin=document.createComment('hidden series');
      g.replaceWith(pin); saved.push([pin,g]);
    }
    stashed.set(panel,saved);
  }
  function toggle(key) {
    const pressed = state.hidden.delete(key);
    if (!pressed) state.hidden.add(key);
    const row = active.querySelector('tr[data-key="'+key+'"]');
    row.classList.toggle('is-off',!pressed);
    row.querySelector('button').setAttribute('aria-pressed',String(pressed));
    syncVisibility(active);
    viewers.get(active)?.refresh();
    emphasize(active,null);
  }
  function emphasize(panel, key) {
    panel.querySelectorAll('.vo-series,tr[data-key]').forEach(node=>{
      node.classList.toggle('is-dim',key!=null && node.dataset.key!==key);
    });
  }
  function renderTable(panel,section,group) {
    const table=el('table',{class:'vo-table vo-keys vo-traj-key'});
    table.append(el('caption',{class:'sr-only'},group.name+': calibration performance for all clips and the selected clip'));
    const head=el('thead'), top=el('tr'), bottom=el('tr');
    top.append(el('th',{scope:'col',rowspan:2,class:'method-col'},'Calibration'),
      el('th',{scope:'colgroup',colspan:2,class:'overall'},'All '+group.n+' clips'),
      el('th',{scope:'col',class:'num current','data-vo-current':''},'This clip'));
    const heading=(long,short,cls='')=>{
      const h=el('th',{scope:'col',class:'num '+cls});
      h.append(el('span',{class:'vo-long'},long),el('span',{class:'vo-short'},short));
      return h;
    };
    bottom.append(heading('Completed','Done'),heading('Median relative ATE','Median %'),heading('ATE · Relative ATE','ATE · %','current'));
    head.append(top,bottom);
    const body=el('tbody');
    for (const k of order(group)) {
      const m=group.methods[k];
      const tr=el('tr',{'data-key':k,class:'m-'+k+(state.hidden.has(k)?' is-off':'')});
      const th=el('th',{scope:'row'});
      const btn=el('button',{type:'button',class:'vo-key','data-key':k,'aria-pressed':String(!state.hidden.has(k))});
      const name=el('span',{class:'vo-key-name'});
      if (k==='gt' && section.id==='real') name.append('Official calibration',el('span',{class:'method-detail'},' (target-based)'));
      else setBrandText(name,label(k,section));
      btn.append(swatch(k),name);
      th.append(btn);
      tr.append(th,el('td',{class:'num'},m.complete+'/'+m.total),el('td',{class:'num'},m.median==null?'—':pct2(m.median)),el('td',{class:'num current'},'—'));
      tr.addEventListener('click',()=>toggle(k));
      for (const [a,b] of [['pointerenter','pointerleave'],['focusin','focusout']]) {
        tr.addEventListener(a,()=>{if(!state.hidden.has(k)) emphasize(panel,k)});
        tr.addEventListener(b,()=>emphasize(panel,null));
      }
      body.append(tr);
    }
    table.append(head,body);
    panel.querySelector('[data-vo-table]').replaceChildren(table);
  }
  function clipStats(panel,clip,index) {
    panel.querySelector('[data-vo-current]').textContent='Clip '+(index+1);
    for (const tr of panel.querySelectorAll('tbody tr[data-key]')) {
      const cell=tr.lastElementChild, m=clip.methods[tr.dataset.key];
      const ok=m?.status==='ok';
      cell.classList.toggle('vo-fail',!ok);
      if(ok) cell.replaceChildren(el('span',{class:'clip-m'},Number(m.ATE_m.toPrecision(3))+' m'),
        el('span',{class:'clip-rel'},pct2(m.rel_ATE)));
      else cell.textContent=!m||m.status==='none'?'—':m.status==='no-camera'?'no calibration':m.xy?'lost':'failed';
    }
  }

  // ---------- Cumulative curves ----------
  function renderChart(panel, section, group, animate) {
    const host = panel.querySelector('[data-vo-chart]');
    const keys = order(group);
    const plot = el('div', {class: 'vo-plot', tabindex: '0', role: 'group',
      'aria-label': 'Cumulative share of clips by relative ATE for ' + group.name + '. Use the arrow keys to read values.'});
    host.replaceChildren(plot);
    const W = Math.max(260, Math.round(plot.clientWidth || host.clientWidth));
    const narrow = W < 480;
    const H = plot.clientHeight;
    const M = {l: narrow ? 36 : 42, r: narrow ? 10 : 16, t: 10, b: 40};
    const pw = W - M.l - M.r, ph = H - M.t - M.b;
    const lx = Math.log10(LO), hx = Math.log10(HI);
    const X = v => M.l + (Math.log10(Math.min(HI, Math.max(LO, v))) - lx) / (hx - lx) * pw;
    const Y = f => M.t + (1 - f) * ph;
    const svg = svgEl('svg', {class: 'vo-svg', width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img',
      'aria-label': keys.map(k => `${label(k, section)}: ${group.methods[k].complete} of ${group.methods[k].total} clips completed`).join('; ')});
    const grid = svgEl('g', {class: 'vo-grid', 'aria-hidden': 'true'});
    for (const f of [0, .25, .5, .75, 1]) {
      grid.append(svgEl('line', {x1: M.l, x2: M.l + pw, y1: Y(f), y2: Y(f), class: f ? '' : 'vo-baseline'}));
      const t = svgEl('text', {x: M.l - 6, y: Y(f) + 4, 'text-anchor': 'end'});
      t.textContent = f * 100 + '%';
      grid.append(t);
    }
    for (const v of TICKS) {
      grid.append(svgEl('line', {x1: X(v), x2: X(v), y1: M.t, y2: M.t + ph, class: MAJOR.includes(v) ? 'vo-major' : ''}));
      if (narrow && !MAJOR.includes(v)) continue;
      const t = svgEl('text', {x: X(v), y: M.t + ph + 15, 'text-anchor': narrow ? 'middle' : v === LO ? 'start' : v === HI ? 'end' : 'middle'});
      t.textContent = pct(v);
      grid.append(t);
    }
    const title = svgEl('text', {x: M.l + pw / 2, y: H - 5, 'text-anchor': 'middle', class: 'vo-xtitle'});
    title.textContent = 'Relative ATE (log scale)';
    grid.append(title);
    svg.append(grid);
    const defs=svgEl('defs');
    svg.append(defs);
    const gradient=inkGradient(defs, [...INK, INK[0]].map((_,i)=>i/INK.length),
      {x1:M.l,x2:M.l+pw,y1:0,y2:0});
    const paint='url(#'+gradient.id+')';
    const curves = {};
    const layer=svgEl('g');
    svg.append(layer);
    let reveal=null;
    if (animate && !reduce.matches) {
      const id='vo-reveal-'+(++uid);
      const cp=svgEl('clipPath',{id});
      const rect=svgEl('rect',{x:M.l-4,y:0,width:0,height:H});
      cp.append(rect); svg.querySelector('defs').append(cp);
      layer.setAttribute('clip-path','url(#'+id+')');
      reveal={rect,width:pw+8,ms:0};
    }
    for (const k of paintOrder(keys)) {
      const m = group.methods[k], n = m.total;
      const vals = m.rel.filter(v => v != null).sort((a, b) => a - b);
      curves[k] = {vals, n};
      if (!vals.length) continue;
      let d = `M${M.l},${Y(0)}`, c = 0;
      for (const v of vals) { if (v > HI) break; d += `H${X(v).toFixed(1)}V${Y(++c / n).toFixed(1)}`; }
      d += `H${M.l + pw}`;
      const g = svgEl('g', {class: 'vo-series m-' + k, 'data-key': k});
      if (k === 'ours') g.append(svgEl('path', {d, class: 'vo-halo'}));
      g.append(svgEl('path', {d, class: 'vo-line vo-' + kindClass(k), ...(k === 'ours' ? {stroke: paint} : {})}));
      layer.append(g);
    }
    const cross = svgEl('g', {class: 'vo-cross', visibility: 'hidden', 'aria-hidden': 'true'});
    const vline = svgEl('line', {y1: M.t, y2: M.t + ph});
    cross.append(vline);
    svg.append(cross);
    const tip = el('div', {class: 'vo-tip', 'aria-hidden': 'true', hidden: ''});
    plot.append(svg, tip);

    let at = Math.log10(0.01);
    const share = (k, v) => { const {vals, n} = curves[k]; let c = 0; for (const x of vals) { if (x <= v) c++; else break; } return [c, n]; };
    function show(logv, announce) {
      at = Math.min(hx, Math.max(lx, logv));
      const v = 10 ** at, x = X(v);
      vline.setAttribute('x1', x); vline.setAttribute('x2', x);
      cross.querySelectorAll('circle').forEach(c => c.remove());
      const rows = keys.filter(k => !state.hidden.has(k)).map(k => [k, ...share(k, v)]).sort((a, b) => b[1] / b[2] - a[1] / a[2]);
      for (const [k, c, n] of rows) cross.append(svgEl('circle', {cx: x, cy: Y(c / n), r: k === 'ours' ? 4 : 3, class: 'm-' + k + ' vo-dot vo-dot-' + kindClass(k), ...(k === 'ours' ? {fill: paint} : {})}));
      cross.setAttribute('visibility', 'visible');
      const head = el('strong', {}, 'Relative ATE ≤ ' + pct(v));
      const list = el('ol');
      for (const [k, c, n] of rows) {
        const li = el('li'), name = el('span');
        setBrandText(name, label(k, section));
        li.append(swatch(k), name, el('b', {}, Math.round(100 * c / n) + '% · ' + c + '/' + n));
        list.append(li);
      }
      tip.replaceChildren(head, list);
      tip.hidden = false;
      // Keep the readout inside the chart so it cannot move the table.
      tip.classList.toggle('is-below', narrow);
      const left = x > M.l + pw * .55;
      tip.style.left = narrow || left ? '' : (x + 12) + 'px';
      tip.style.right = !narrow && left ? (W - x + 12) + 'px' : '';
      if (announce) setBrandText(live, 'Relative ATE at most ' + pct(v) + ': ' + rows.map(([k, c, n]) => `${label(k, section)} ${c} of ${n}`).join(', '));
    }
    const hide = () => { cross.setAttribute('visibility', 'hidden'); tip.hidden = true; };
    svg.addEventListener('pointermove', e => {
      const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) * W / r.width;
      if (x < M.l - 4 || x > M.l + pw + 4) { hide(); return; }
      show(lx + (x - M.l) / pw * (hx - lx));
    });
    svg.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch' && document.activeElement !== plot) hide(); });
    plot.addEventListener('focus', () => show(at, true));
    plot.addEventListener('blur', hide);
    plot.addEventListener('keydown', e => {
      const step = e.shiftKey ? 1 / 3 : 1 / 12;
      const next = {ArrowRight: at + step, ArrowUp: at + step, ArrowLeft: at - step, ArrowDown: at - step, Home: lx, End: hx}[e.key];
      if (e.key === 'Escape') { hide(); return; }
      if (next == null) return;
      e.preventDefault();
      show(next, true);
    });
    return reveal;
  }

  function clipLabels(clips) {
    const total = {}, seen = {};
    for (const c of clips) total[c.trajectory] = (total[c.trajectory] ?? 0) + 1;
    return clips.map(c => total[c.trajectory] > 1 ? `${c.trajectory} · video ${seen[c.trajectory] = (seen[c.trajectory] ?? 0) + 1}` : c.trajectory);
  }
  // Default: a typical clip. Among clips where RayCal completes with the most
  // methods tracking, take the one whose RayCal error is nearest its group median.
  function defaultClip(clips, group) {
    const median = group.methods.ours?.median;
    let best = 0, score = -Infinity;
    clips.forEach((c, i) => {
      const ours = c.methods.ours;
      if (ours?.status !== 'ok') return;
      const tracking = Object.values(c.methods).filter(m => m.status === 'ok').length;
      const s = tracking * 100 - (median ? Math.abs(Math.log(ours.rel_ATE / median)) : 0);
      if (s > score) { score = s; best = i; }
    });
    return best;
  }

  // Only the current clip's paths and cells change on loop. The ECDF is
  // defined over the group, not the current example.
  function showClip(panel, index) {
    const t=timelines.get(panel);
    if (!t) return;
    const {clips,group,names,select,view}=t;
    const i=(index+clips.length)%clips.length;
    const clip=clips[i];
    t.elapsed=0; t.ink=reduce.matches?1:0; t.index=state.clip[group.id]=i;
    select.value=String(i);
    panel.querySelector('[data-vo-meta]').textContent=clip.path_m.toFixed(2)+' m · '+clip.frames+' frames · Clip '+(i+1)+' of '+clips.length;
    view.set(clip,names[i],paintOrder(order(group)));
    syncVisibility(panel);
    clipStats(panel,clip,i);
    t.progress.style.transform='scaleX(0)';
    view.draw(reduce.matches?1:0);
    wake();
  }

  let raf=0, last=0;
  const visible=new Set();
  const seen=selector=>visible.has(active.querySelector(selector));
  function wake() {
    if (!raf && (seen('.vo-traj-plot')||seen('.vo-chart')) && !document.hidden && timelines.has(active)) {
      last=performance.now(); raf=requestAnimationFrame(tick);
    }
  }
  function tick(now) {
    raf=0;
    const t=timelines.get(active);
    if (!t || document.hidden) return;
    const viewOn=seen('.vo-traj-plot'), plotOn=seen('.vo-chart');
    if(!viewOn && !plotOn) return;
    const dt=clampTime(now-last);
    last=now;
    const moving=play && viewOn && !active.querySelector('.vo-traj-pick select:focus-visible, .vo-table:focus-within') && !(fineHover.matches && active.querySelector('.vo-table:hover'));
    if (moving) t.elapsed+=dt;
    if (t.elapsed>=cycleMs) { showClip(active,t.index+1); return; }
    const age=t.elapsed/cycleMs;
    const sway=play && !reduce.matches ? .24*Math.sin(2*Math.PI*age) : 0;
    if (moving) t.progress.style.transform='scaleX('+age+')';
    if (plotOn && !reduce.matches && t.reveal) {
      t.reveal.ms+=dt;
      const f=Math.min(1,t.reveal.ms/1100);
      t.reveal.rect.setAttribute('width',String(t.reveal.width*(1-(1-f)**2)));
      if (f===1) t.reveal=null;
    }
    if (viewOn && (t.ink<1 || moving)) {
      t.ink=reduce.matches ? 1 : Math.min(1,t.ink+dt/1650);
      t.view.draw(t.ink,sway);
    }
    if ((viewOn && (play || t.ink<1)) || (plotOn && t.reveal)) raf=requestAnimationFrame(tick);
  }
  function clampTime(ms) { return Math.max(0,Math.min(100,ms)); }
  function redraw(panel) {
    const t=timelines.get(panel);
    if (!t) return;
    t.width=panel.clientWidth;
    t.view.fit();
    renderChart(panel,sectionOf(panel),t.group,false);
    syncVisibility(panel);
    t.reveal=null;
  }
  async function render(panel) {
    if (!state.summary || panel!==active) return;
    const ticket=++serial, section=sectionOf(panel), group=groupOf(section);
    const select=panel.querySelector('[data-vo-traj] select');
    const picker=panel.querySelector('select[data-vo-groups]');
    if(picker) picker.value=group.id;
    for(const b of panel.querySelectorAll('[data-vo-group]')) b.setAttribute('aria-pressed',String(b.dataset.voGroup===group.id));
    timelines.delete(panel);
    const plot=panel.querySelector('[data-vo-traj-plot]');
    const host=panel.querySelector('[data-vo-traj]');
    const loader=el('p',{class:'vo-loading'},'Loading trajectories…');
    plot.replaceChildren(loader);
    select.replaceChildren();
    host.setAttribute('aria-busy','true');
    panel.querySelector('.vo-progress i').style.transform='scaleX(0)';
    panel.querySelector('[data-vo-meta]').textContent='';
    renderTable(panel,section,group);
    const reveal=renderChart(panel,section,group,true);
    const width=panel.clientWidth;
    try {
      const [data,{makeViewer}]=await Promise.all([fetchGroup(group.id),import('./vo-viewer.js')]);
      if (active!==panel || ticket!==serial) return;
      if (!viewers.has(panel)) viewers.set(panel,makeViewer(panel,{svgEl,inkGradient,kindClass,onInspect:()=>{
        setCycle(false);
        const t=timelines.get(panel);
        if(t) t.ink=1;
      }}));
      const names=clipLabels(data.clips);
      select.replaceChildren(...names.map((n,i)=>el('option',{value:i},n)));
      select.dataset.group=group.id;
      timelines.set(panel,{group,clips:data.clips,names,select,view:viewers.get(panel),reveal,width,
        progress:panel.querySelector('.vo-progress i')});
      showClip(panel,state.clip[group.id]??defaultClip(data.clips,group));
      if(panel.clientWidth!==width) redraw(panel);
    } catch(error) {
      if(ticket!==serial) return;
      console.error('VO trajectory',error);
      loader.textContent='Could not load trajectories. ';
      const retry=el('button',{type:'button'},'Retry');
      retry.onclick=()=>render(panel);
      loader.append(retry); plot.replaceChildren(loader);
    } finally {
      if (ticket===serial) host.removeAttribute('aria-busy');
    }
  }
  for(const panel of vo.querySelectorAll('[role=tabpanel]')) {
    const id=panel.dataset.voSection;
    state.group[id]=panel.dataset.initialGroup;
    const setGroup=g=>{state.group[id]=g;render(panel)};
    for(const b of panel.querySelectorAll('[data-vo-group]')) b.onclick=()=>setGroup(b.dataset.voGroup);
    panel.querySelector('select[data-vo-groups]')?.addEventListener('change',e=>setGroup(e.target.value));
    const select=panel.querySelector('[data-vo-traj] select');
    select.onchange=()=>showClip(panel,+select.value);
    panel.querySelector('[data-vo-prev]').onclick=()=>showClip(panel,+select.value-1);
    panel.querySelector('[data-vo-next]').onclick=()=>showClip(panel,+select.value+1);
    panel.querySelector('[data-vo-cycle]').onclick=()=>setCycle(!play);
  }
  setCycle(play);
  const tabs=installPanelTabs(vo,{onChange:panel=>{
    active=panel;
    history.replaceState(history.state,'','#'+panel.id);
    render(panel);
  }});
  function followFragment() {
    const i=tabs.panels.findIndex(p=>p.id===location.hash.slice(1));
    if (i<0) return;
    tabs.select(i); active=tabs.panels[i];
    root.scrollIntoView({behavior:'instant',block:'start'});
    render(active);
  }
  window.addEventListener('hashchange',followFragment);
  followFragment();
  const screen=new IntersectionObserver(entries=>{
    for(const e of entries) {
      if (e.intersectionRatio>=.1) visible.add(e.target); else visible.delete(e.target);
    }
    wake();
  },{threshold:.1});
  for(const stage of vo.querySelectorAll('.vo-traj-plot,.vo-chart')) screen.observe(stage);
  document.addEventListener('visibilitychange',wake);
  reduce.addEventListener('change',()=>{
    if (reduce.matches) {
      setCycle(false);
      const t=timelines.get(active);
      if(t) { t.ink=1; redraw(active); t.view.draw(1,0); }
    }
  });
  let resize=0;
  new ResizeObserver(()=>{
    cancelAnimationFrame(resize);
    resize=requestAnimationFrame(()=>{
      const t=timelines.get(active);
      if (t && (t.width!==active.clientWidth || active.querySelector('.vo-plot svg').height.baseVal.value!==active.querySelector('.vo-plot').clientHeight)) redraw(active);
    });
  }).observe(vo);
  const load = () => fetch(base + 'vo/summary.json').then(r => {
    if (!r.ok) throw Error('vo/summary.json');
    return r.json();
  }).then(summary => {
    state.summary = summary;
    root.classList.add('vo-ready');
    render(active);
  }).catch(() => {
    vo.querySelectorAll('[data-vo-chart]').forEach(h => h.replaceChildren(el('p', {class: 'vo-loading'}, 'Results could not be loaded.')));
  });
  const near = new IntersectionObserver(entries => {
    if (entries.some(e => e.isIntersecting)) { near.disconnect(); load(); }
  }, {rootMargin: '800px 0px'});
  near.observe(root);
}
