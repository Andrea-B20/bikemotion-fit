// Rilevamento di adesivi colorati (marker) vicino ai punti stimati da MediaPipe.
// Gli adesivi sui reperi ossei (trocantere, epicondilo, malleolo, ...) rendono i punti più stabili
// e coerenti con le convenzioni del bike fitting.
import { LM, sideIndices } from './geometry.js';

export const MARKER_PRESETS = {
  green: { label: 'Verde fluo', h: 100, swatch: '#5cff3a' },
  yellow: { label: 'Giallo fluo', h: 62, swatch: '#f2ff2e' },
  orange: { label: 'Arancio fluo', h: 22, swatch: '#ff7a1a' },
  pink: { label: 'Rosa / fucsia fluo', h: 325, swatch: '#ff2ea6' },
};

export function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) {
    if (mx === r) h = 60 * (((g - b) / d) % 6);
    else if (mx === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  if (h < 0) h += 360;
  return { h, s: mx ? d / mx : 0, v: mx };
}

/** Bersaglio di colore: preset o campione. */
export function makeTarget({ h, s = null, v = null, tol = 18 }) {
  return { h, tol, sMin: s != null ? Math.max(0.35, s * 0.6) : 0.45, vMin: v != null ? Math.max(0.3, v * 0.55) : 0.4 };
}

/** Campiona il colore medio intorno a (x,y) in un ImageData. */
export function sampleTarget(img, x, y, r = 3) {
  let R = 0, G = 0, B = 0, n = 0;
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    const xx = Math.round(x + i), yy = Math.round(y + j);
    if (xx < 0 || yy < 0 || xx >= img.width || yy >= img.height) continue;
    const k = (yy * img.width + xx) * 4;
    R += img.data[k]; G += img.data[k + 1]; B += img.data[k + 2]; n++;
  }
  if (!n) return null;
  const hsv = rgbToHsv(R / n, G / n, B / n);
  if (hsv.s < 0.3 || hsv.v < 0.3) return null; // colore troppo spento per essere un adesivo fluo
  return makeTarget(hsv);
}

function matches(data, k, t) {
  const { h, s, v } = rgbToHsv(data[k], data[k + 1], data[k + 2]);
  if (s < t.sMin || v < t.vMin) return false;
  let d = Math.abs(h - t.h); if (d > 180) d = 360 - d;
  return d <= t.tol;
}

/** Cerca il blob del colore bersaglio più vicino a (cx,cy) entro `radius` (coordinate dell'ImageData). */
export function findMarker(img, cx, cy, radius, target, used = []) {
  const W = img.width, H = img.height;
  const x0 = Math.max(0, Math.floor(cx - radius)), x1 = Math.min(W - 1, Math.ceil(cx + radius));
  const y0 = Math.max(0, Math.floor(cy - radius)), y1 = Math.min(H - 1, Math.ceil(cy + radius));
  const ww = x1 - x0 + 1, hh = y1 - y0 + 1;
  if (ww <= 0 || hh <= 0) return null;
  const mask = new Uint8Array(ww * hh);
  for (let y = 0; y < hh; y++) for (let x = 0; x < ww; x++) {
    if (matches(img.data, ((y + y0) * W + (x + x0)) * 4, target)) mask[y * ww + x] = 1;
  }
  const blobs = [];
  const stack = [];
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] !== 1) continue;
    let sx = 0, sy = 0, n = 0;
    stack.push(i); mask[i] = 2;
    while (stack.length) {
      const q = stack.pop(), qx = q % ww, qy = (q / ww) | 0;
      sx += qx; sy += qy; n++;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = qx + dx, ny = qy + dy;
        if (nx < 0 || ny < 0 || nx >= ww || ny >= hh) continue;
        const ni = ny * ww + nx;
        if (mask[ni] === 1) { mask[ni] = 2; stack.push(ni); }
      }
    }
    blobs.push({ x: sx / n + x0, y: sy / n + y0, area: n });
  }
  if (!blobs.length) return null;
  const maxA = Math.max(...blobs.map((b) => b.area));
  const minArea = Math.max(3, maxA * 0.15);
  let best = null, bd = Infinity;
  for (const b of blobs) {
    if (b.area < minArea) continue;
    if (used.some((u) => Math.hypot(u.x - b.x, u.y - b.y) < 2)) continue;
    const d = Math.hypot(b.x - cx, b.y - cy);
    if (d <= radius && d < bd) { bd = d; best = b; }
  }
  return best;
}

/** Elenco dei punti da cercare per tipo di ripresa. `spindle` = 5° metatarso (vicino al perno del pedale). */
export function markerPlan(view, side = 'right') {
  if (view === 'front') {
    return [
      { key: 'lHip', idx: LM.L_HIP, label: 'Spina iliaca sx' }, { key: 'rHip', idx: LM.R_HIP, label: 'Spina iliaca dx' },
      { key: 'lKnee', idx: LM.L_KNEE, label: 'Rotula sx' }, { key: 'rKnee', idx: LM.R_KNEE, label: 'Rotula dx' },
      { key: 'lAnkle', idx: LM.L_ANKLE, label: 'Caviglia sx' }, { key: 'rAnkle', idx: LM.R_ANKLE, label: 'Caviglia dx' },
    ];
  }
  const s = sideIndices(side);
  return [
    { key: 'shoulder', idx: s.shoulder, label: 'Acromion (spalla)' },
    { key: 'elbow', idx: s.elbow, label: 'Epicondilo laterale (gomito)' },
    { key: 'wrist', idx: s.wrist, label: 'Stiloide ulnare (polso)' },
    { key: 'hip', idx: s.hip, label: 'Grande trocantere (anca)' },
    { key: 'knee', idx: s.knee, label: 'Epicondilo laterale (ginocchio)' },
    { key: 'ankle', idx: s.ankle, label: 'Malleolo laterale (caviglia)' },
    { key: 'spindle', idx: null, label: '5° metatarso (scarpa)', from: [s.heel, s.foot, 0.7] },
  ];
}

/**
 * Raffina i landmark di un frame con gli adesivi.
 * img: ImageData ridotto; k = img.width / larghezza video. Ritorna { lm, extra, hits }.
 */
export function refineWithMarkers(img, k, lm, plan, target) {
  if (!lm || !target) return { lm, extra: null, hits: 0 };
  const out = lm.map((p) => ({ ...p }));
  const extra = {};
  const used = [];
  const radius = Math.max(6, 0.045 * Math.max(img.width, img.height));
  let hits = 0;
  for (const m of plan) {
    let p;
    if (m.idx != null) p = lm[m.idx];
    else {
      const [a, b, t] = m.from;
      if (lm[a].v < 0.2 || lm[b].v < 0.2) continue;
      p = { x: lm[a].x + (lm[b].x - lm[a].x) * t, y: lm[a].y + (lm[b].y - lm[a].y) * t };
    }
    if (!p) continue;
    const r = m.key === 'spindle' ? radius * 1.4 : radius;
    const f = findMarker(img, p.x * k, p.y * k, r, target, used);
    if (!f) continue;
    used.push(f);
    hits++;
    const q = { x: f.x / k, y: f.y / k };
    if (m.idx != null) out[m.idx] = { x: q.x, y: q.y, v: Math.max(lm[m.idx].v, 0.95), marker: true };
    else extra[m.key] = q;
  }
  return { lm: out, extra: Object.keys(extra).length ? extra : null, hits };
}
