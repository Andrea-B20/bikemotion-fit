// Elaborazione offline di un video: posa per ogni fotogramma (+ adesivi opzionali).
import { refineWithMarkers, createMarkerTracker } from './markers.js';

export function seekVideo(v, t) {
  return new Promise((resolve) => {
    if (Math.abs(v.currentTime - t) < 1e-4 && v.readyState >= 2) return resolve();
    const done = () => { v.removeEventListener('seeked', done); resolve(); };
    v.addEventListener('seeked', done);
    v.currentTime = t;
  });
}

export function once(el, ev) { return new Promise((r) => el.addEventListener(ev, r, { once: true })); }

/** Carica un Blob in un elemento video e ne garantisce la durata (i webm di MediaRecorder non la dichiarano). */
export async function loadBlob(v, blob) {
  v.srcObject = null;
  v.src = URL.createObjectURL(blob);
  v.muted = true; v.playsInline = true;
  await once(v, 'loadedmetadata');
  if (!Number.isFinite(v.duration)) {
    v.currentTime = 1e7;
    await once(v, 'durationchange');
  }
  await seekVideo(v, 0);
}

/**
 * opts: { fps, start, end, onProgress(p, k, total), markers: { target, plan } | null, shouldAbort() }
 * Ritorna i frame nel formato del motore di analisi: [{ t, lm, extra }].
 */
export async function processVideo(v, pose, opts = {}) {
  const fps = opts.fps || 30;
  const start = Math.max(0, opts.start || 0);
  const end = Math.min(v.duration, opts.end || v.duration);
  const total = Math.max(1, Math.floor((end - start) * fps));
  pose.reset();
  let small = null, sctx = null, k = 1;
  if (opts.markers?.target) {
    // 1280 px: un adesivo da 15 mm è largo ≈ 5 px, il centro si trova entro ≈ 2 mm (a 640 px ≈ 4 mm)
    k = Math.min(1, 1280 / v.videoWidth);
    small = document.createElement('canvas');
    small.width = Math.round(v.videoWidth * k); small.height = Math.round(v.videoHeight * k);
    sctx = small.getContext('2d', { willReadFrequently: true });
  }
  const frames = [];
  const tracker = createMarkerTracker();
  for (let i = 0; i <= total; i++) {
    if (opts.shouldAbort?.()) break;
    const t = start + i / fps;
    if (t > end) break;
    await seekVideo(v, t);
    let lm = pose.detect(v, v.videoWidth, v.videoHeight, (t - start) * 1000);
    let extra = null, mk = null;
    if (lm && sctx) {
      sctx.drawImage(v, 0, 0, small.width, small.height);
      const img = sctx.getImageData(0, 0, small.width, small.height);
      const r = refineWithMarkers(img, k, lm, opts.markers.plan, opts.markers.target, tracker);
      lm = r.lm; extra = r.extra;
      mk = { hits: r.hits, expected: opts.markers.plan.length, blur: r.blur };
    }
    frames.push({ t, lm, extra, mk });
    if (i % 4 === 0) opts.onProgress?.(i / total, i, total, lm);
  }
  return frames;
}

/** Immagine (dataURL) del fotogramma i con overlay disegnato da drawFn(ctx). */
export async function snapshot(v, t, drawFn, maxW = 900) {
  await seekVideo(v, t);
  const s = Math.min(1, maxW / v.videoWidth);
  const c = document.createElement('canvas');
  c.width = Math.round(v.videoWidth * s); c.height = Math.round(v.videoHeight * s);
  const ctx = c.getContext('2d');
  ctx.drawImage(v, 0, 0, c.width, c.height);
  const ov = document.createElement('canvas');
  ov.width = v.videoWidth; ov.height = v.videoHeight;
  drawFn(ov.getContext('2d'));
  ctx.drawImage(ov, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.82);
}
