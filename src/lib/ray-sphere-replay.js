// Only request recording assets after an explicit open. No solver or network service.
document.querySelectorAll('details[data-ray-replay]').forEach(panel => {
  const el = s => panel.querySelector(s);
  const video = el('video'), select = el('select'), prev = el('[data-prev]'), next = el('[data-next]');
  const root = panel.dataset.root;
  let manifest, loading = false;
  const current = () => manifest?.cases[select.value];
  const position = () => Math.min(current().states.length - 1, Math.floor(video.currentTime * manifest.fps));
  function paint() {
    if (!current()) return;
    const i = position(), states = current().states, s = states[i];
    el('[data-position]').textContent = 'State ' + (i + 1) + ' / ' + states.length;
    const metric = s.meanDeg < 0.001 ? s.meanDeg.toExponential(2) : s.meanDeg.toFixed(3);
    const status = i === states.length - 1 ? ' · ' + current().termination.replaceAll('_',' ') : '';
    el('[data-measure]').textContent = 'Iteration ' + s.iteration + ' · mean angular error ' + metric + '°' + status;
    prev.disabled = !i || video.readyState < 1;
    next.disabled = i === states.length - 1 || video.readyState < 1;
  }
  function choose() {
    video.pause();
    video.src = root + select.value + '.mp4';
    video.preload = 'metadata';
    video.load();
    paint();
  }
  async function open() {
    if (!panel.open) { video.pause(); return; }
    if (loading || manifest) return;
    loading = true;
    try {
      const res = await fetch(root + 'manifest.json');
      if (!res.ok) throw Error();
      manifest = await res.json();
      select.disabled = false;
      el('.steps').hidden = false;
      choose();
    } catch {
      el('[data-measure]').textContent = 'The replay could not load. Try a direct download below.';
    } finally { loading = false; }
  }
  panel.addEventListener('toggle',open);
  select.addEventListener('change',choose);
  for (const [button,delta] of [[prev,-1],[next,1]]) button.addEventListener('click',() => {
    video.pause();
    const i = Math.max(0,Math.min(current().states.length-1,position()+delta));
    video.currentTime = (i + 0.5) / manifest.fps; // Seek inside, not on the boundary of, an encoded frame.
    paint();
  });
  for (const event of ['loadedmetadata','timeupdate','seeked','ended']) video.addEventListener(event,paint);
  video.addEventListener('error',() => {
    el('[data-measure]').textContent = 'Video playback is unavailable. Try a direct download below.';
  });
  if (panel.open) open();
});
