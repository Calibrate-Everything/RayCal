// One fetch per orientation. Feed fMP4 to the decoder while bytes arrive,
// retaining the same response as a fallback on browsers without MSE.
export async function streamHero(video, response, signal, attach) {
  const mime = 'video/mp4; codecs="avc1.640029"'; // H.264 High, level 4.1
  const Media = window.MediaSource || window.ManagedMediaSource;
  if (!response.body || !Media?.isTypeSupported(mime)) {
    attach(await response.blob());
    return;
  }
  const media = new Media();
  const backup = response.clone();
  function until(target, event) {
    return new Promise((resolve, reject) => {
      const stop = new AbortController();
      const done = e => {
        stop.abort();
        if (e.type === event) resolve();
        else reject(new Error(e.type));
      };
      for (const [owner, name] of [[target,event],[video,'error'],[media,'sourceclose'],[signal,'abort']]) {
        owner.addEventListener(name, done, {signal:stop.signal});
      }
    });
  }
  try {
    signal.throwIfAborted();
    const open = until(media, 'sourceopen');
    video.disableRemotePlayback = true;
    attach(media);
    await open;
    const buffer = media.addSourceBuffer(mime);
    const reader = response.body.getReader();
    while (true) {
      const {value, done} = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      buffer.appendBuffer(value);
      await until(buffer, 'updateend');
    }
    media.endOfStream();
    void backup.body.cancel().catch(() => {});
  } catch (error) {
    if (signal.aborted) return;
    attach(await backup.blob());
  }
}
