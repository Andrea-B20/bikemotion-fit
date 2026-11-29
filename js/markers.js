// Rilevamento di adesivi colorati (marker) vicino ai punti stimati da MediaPipe.
// Gli adesivi sui reperi ossei (trocantere, epicondilo, malleolo, ...) rendono i punti più stabili
// e coerenti con le convenzioni del bike fitting.
import { LM, sideIndices } from './geometry.js';

export const MARKER_PRESETS = {
  // verde: tolleranza ampia (≈ 87–143°) per coprire sia il verde fluo, che tira al giallo, sia i verdi da
  // ufficio più bluastri; il verde non compare nella pelle e quasi mai nell'abbigliamento
  green: { label: 'Verde (fluo o brillante)', h: 115, tol: 28, swatch: '#5cff3a' },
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
export function findMarker(img, cx, cy, radius, target, used = [], alt = null) {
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
    let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, n = 0;
    stack.push(i); mask[i] = 2;
    while (stack.length) {
      const q = stack.pop(), qx = q % ww, qy = (q / ww) | 0;
      sx += qx; sy += qy; sxx += qx * qx; syy += qy * qy; sxy += qx * qy; n++;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = qx + dx, ny = qy + dy;
        if (nx < 0 || ny < 0 || nx >= ww || ny >= hh) continue;
        const ni = ny * ww + nx;
        if (mask[ni] === 1) { mask[ni] = 2; stack.push(ni); }
      }
    }
    // momenti del secondo ordine: un adesivo tondo mosso diventa allungato nella direzione del moto;
    // lunghezza del mosso ≈ √(12·(σ²maggiore − σ²minore))
    const mx = sx / n, my = sy / n;
    const cxx = sxx / n - mx * mx, cyy = syy / n - my * my, cxy = sxy / n - mx * my;
    const tr = (cxx + cyy) / 2, dd = Math.sqrt(Math.max(0, ((cxx - cyy) / 2) ** 2 + cxy * cxy));
    const blur = Math.sqrt(Math.max(0, 12 * (2 * dd)));
    blobs.push({ x: mx + x0, y: my + y0, area: n, blur, size: 4 * Math.sqrt(Math.max(0, tr - dd)) });
  }
  if (!blobs.length) return null;
  const maxA = Math.max(...blobs.map((b) => b.area));
  const minArea = Math.max(3, maxA * 0.15);
  let best = null, bd = Infinity;
  for (const b of blobs) {
    if (b.area < minArea) continue;
    if (used.some((u) => Math.hypot(u.x - b.x, u.y - b.y) < 2)) continue;
    const d = Math.hypot(b.x - cx, b.y - cy);
    if (d > radius) continue;
    // con il tracciamento conta anche la vicinanza al punto stimato dalla posa (alt)
    const score = alt ? d + 0.5 * Math.hypot(b.x - alt.x, b.y - alt.y) : d;
    if (score < bd) { bd = score; best = b; }
  }
  return best;
}

/** Elenco dei punti da cercare per tipo di ripresa. `crank` = adesivo sulla faccia esterna della pedivella, 3–5 cm dal pedale. */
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
    { key: 'crank', idx: null, label: 'Pedivella, 3–5 cm dal pedale verso il centro', from: [s.heel, s.foot, 0.7] },
  ];
}

/** Stato del tracciamento degli adesivi tra fotogrammi consecutivi (uno per ripresa). */
export function createMarkerTracker() { return { prev: {}, prev2: {}, jumps: 0, areas: {}, partial: 0 }; }

/**
 * Raffina i landmark di un frame con gli adesivi.
 * img: ImageData ridotto; k = img.width / larghezza video; tracker (facoltativo) = stato tra fotogrammi.
 * Ritorna { lm, extra, hits, blur: { crank?, ankle? } (px del video) }.
 */
export function refineWithMarkers(img, k, lm, plan, target, tracker = null) {
  if (!lm || !target) return { lm, extra: null, hits: 0, blur: {} };
  const out = lm.map((p) => ({ ...p }));
  const extra = {};
  const used = [];
  const blur = {};
  const radius = Math.max(6, 0.045 * Math.max(img.width, img.height));
  const found = {};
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
    const r = m.key === 'crank' ? radius * 1.4 : radius;
    const pose = { x: p.x * k, y: p.y * k };
    // previsione a velocità costante dai due fotogrammi precedenti: il centro di ricerca segue l'adesivo
    const a1 = tracker?.prev[m.key], a2 = tracker?.prev2[m.key];
    const pred = a1 ? (a2 ? { x: 2 * a1.x - a2.x, y: 2 * a1.y - a2.y } : a1) : null;
    let f = pred ? findMarker(img, pred.x, pred.y, r * 0.8, target, used, pose) : null;
    if (!f) f = findMarker(img, pose.x, pose.y, r, target, used);
    // salto incoerente con il moto precedente: probabilmente un altro oggetto dello stesso colore
    if (f && pred && Math.hypot(f.x - pred.x, f.y - pred.y) > r * 1.2) { tracker.jumps++; f = null; }
    // adesivo visto a metà (sta entrando o uscendo da dietro la scarpa): il centro della macchia è spostato
    // verso la parte visibile, quindi si scarta se è molto più piccolo del solito
    if (f && tracker) {
      const hist = (tracker.areas[m.key] ||= []);
      const typical = hist.length >= 5 ? [...hist].sort((a, b) => a - b)[Math.floor(hist.length / 2)] : null;
      if (typical && f.area < 0.5 * typical) { tracker.partial++; f = null; }
      else { hist.push(f.area); if (hist.length > 40) hist.shift(); }
    }
    if (!f) { if (tracker) { tracker.prev2[m.key] = null; tracker.prev[m.key] = null; } continue; }
    used.push(f);
    found[m.key] = { f, m };
    hits++;
  }
  // caviglia e pedivella sono vicine: l'adesivo della pedivella è sempre più lontano dal ginocchio del malleolo
  const kn = found.knee?.f, an = found.ankle?.f, spn = found.crank?.f;
  if (kn && an && spn && Math.hypot(spn.x - kn.x, spn.y - kn.y) < Math.hypot(an.x - kn.x, an.y - kn.y)) {
    found.ankle.f = spn; found.crank.f = an;
  }
  for (const [key, { f, m }] of Object.entries(found)) {
    const q = { x: f.x / k, y: f.y / k };
    if (m.idx != null) out[m.idx] = { x: q.x, y: q.y, v: Math.max(lm[m.idx].v, 0.95), marker: true };
    else extra[key] = q;
    if (key === 'crank' || key === 'ankle') { blur[key] = f.blur / k; blur[key + 'Rel'] = f.blur / Math.max(1, f.size); }
    if (tracker) { tracker.prev2[key] = tracker.prev[key]; tracker.prev[key] = { x: f.x, y: f.y }; }
  }
  return { lm: out, extra: Object.keys(extra).length ? extra : null, hits, blur };
}
