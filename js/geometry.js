// Geometria 2D, filtri e utilità numeriche. Nessuna dipendenza dal DOM (testabile in Node).

export const LM = {
  NOSE: 0, L_EAR: 7, R_EAR: 8,
  L_SHOULDER: 11, R_SHOULDER: 12, L_ELBOW: 13, R_ELBOW: 14, L_WRIST: 15, R_WRIST: 16,
  L_HIP: 23, R_HIP: 24, L_KNEE: 25, R_KNEE: 26, L_ANKLE: 27, R_ANKLE: 28,
  L_HEEL: 29, R_HEEL: 30, L_FOOT: 31, R_FOOT: 32,
};

export function sideIndices(side) {
  const L = side === 'left';
  return {
    ear: L ? LM.L_EAR : LM.R_EAR,
    shoulder: L ? LM.L_SHOULDER : LM.R_SHOULDER,
    elbow: L ? LM.L_ELBOW : LM.R_ELBOW,
    wrist: L ? LM.L_WRIST : LM.R_WRIST,
    hip: L ? LM.L_HIP : LM.R_HIP,
    knee: L ? LM.L_KNEE : LM.R_KNEE,
    ankle: L ? LM.L_ANKLE : LM.R_ANKLE,
    heel: L ? LM.L_HEEL : LM.R_HEEL,
    foot: L ? LM.L_FOOT : LM.R_FOOT,
  };
}

export const RAD = 180 / Math.PI;
export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
export const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
export const mul = (a, k) => ({ x: a.x * k, y: a.y * k });
export const dot = (a, b) => a.x * b.x + a.y * b.y;
export const norm = (a) => Math.hypot(a.x, a.y);
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** Angolo interno in gradi con vertice in b (0..180). */
export function angleAt(a, b, c) {
  const u = sub(a, b), v = sub(c, b);
  const nu = norm(u), nv = norm(v);
  if (nu === 0 || nv === 0) return NaN;
  const cos = Math.min(1, Math.max(-1, dot(u, v) / (nu * nv)));
  return Math.acos(cos) * RAD;
}

/** Elevazione (gradi) del segmento from→to rispetto all'orizzontale, coordinate immagine (y verso il basso). */
export function elevation(from, to) {
  return Math.atan2(-(to.y - from.y), Math.abs(to.x - from.x)) * RAD;
}

/** Fit del cerchio ai minimi quadrati (Kåsa) con un passaggio di rimozione outlier. */
export function fitCircle(points) {
  const pts = points.filter(Boolean);
  if (pts.length < 8) return null;
  let res = kasa(pts);
  if (!res) return null;
  const resid = pts.map((p) => Math.abs(dist(p, { x: res.cx, y: res.cy }) - res.r));
  const rms = Math.sqrt(resid.reduce((s, e) => s + e * e, 0) / resid.length);
  const kept = pts.filter((_, i) => resid[i] <= 2.5 * rms + 1e-9);
  if (kept.length >= 8 && kept.length < pts.length) res = kasa(kept) || res;
  const r2 = pts.map((p) => dist(p, { x: res.cx, y: res.cy }) - res.r);
  const rms2 = Math.sqrt(r2.reduce((s, e) => s + e * e, 0) / r2.length);
  // copertura angolare: quanti settori da 30° sono rappresentati
  const sectors = new Set(pts.map((p) => Math.floor(((Math.atan2(p.y - res.cy, p.x - res.cx) * RAD + 360) % 360) / 30)));
  return { cx: res.cx, cy: res.cy, r: res.r, rms: rms2, relResidual: rms2 / res.r, coverage: sectors.size / 12 };
}

function kasa(pts) {
  // minimizza Σ (x²+y² + D x + E y + F)²
  let sxx = 0, sxy = 0, syy = 0, sx = 0, sy = 0, n = pts.length, sxz = 0, syz = 0, sz = 0;
  for (const p of pts) {
    const z = p.x * p.x + p.y * p.y;
    sxx += p.x * p.x; sxy += p.x * p.y; syy += p.y * p.y; sx += p.x; sy += p.y;
    sxz += p.x * z; syz += p.y * z; sz += z;
  }
  const A = [[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, n]];
  const b = [-sxz, -syz, -sz];
  const sol = solve3(A, b);
  if (!sol) return null;
  const [D, E, F] = sol;
  const cx = -D / 2, cy = -E / 2;
  const r2 = cx * cx + cy * cy - F;
  if (!(r2 > 0)) return null;
  return { cx, cy, r: Math.sqrt(r2) };
}

function solve3(A, b) {
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < 3; c++) {
    let p = c;
    for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < 3; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k];
    }
  }
  return [M[0][3] / M[0][0], M[1][3] / M[1][1], M[2][3] / M[2][2]];
}

/**
 * Ellisse ad assi allineati con l'immagine (a x² + c y² + d x + e y = 1), con rimozione outlier.
 * Il cerchio della pedivella ripreso di sbieco diventa un'ellisse: rx/ry = cos(angolo di sbieco).
 */
export function fitEllipseAxis(points) {
  let pts = points.filter(Boolean);
  if (pts.length < 12) return null;
  let res = null;
  for (let pass = 0; pass < 2; pass++) {
    // centratura per stabilità numerica
    const mx = pts.reduce((s, p) => s + p.x, 0) / pts.length, my = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    const sc = Math.max(1, Math.sqrt(pts.reduce((s, p) => s + (p.x - mx) ** 2 + (p.y - my) ** 2, 0) / pts.length));
    const A = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], b = [0, 0, 0, 0];
    for (const p of pts) {
      const x = (p.x - mx) / sc, y = (p.y - my) / sc;
      const row = [x * x, y * y, x, y];
      for (let i = 0; i < 4; i++) { b[i] += row[i]; for (let j = 0; j < 4; j++) A[i][j] += row[i] * row[j]; }
    }
    const sol = solveN(A, b);
    if (!sol) return null;
    const [a, c, d, e] = sol;
    if (!(a > 0 && c > 0)) return null;
    const cx = -d / (2 * a), cy = -e / (2 * c);
    const G = 1 + a * cx * cx + c * cy * cy;
    if (!(G > 0)) return null;
    res = { cx: mx + cx * sc, cy: my + cy * sc, rx: Math.sqrt(G / a) * sc, ry: Math.sqrt(G / c) * sc };
    const resid = pts.map((p) => Math.abs(Math.hypot((p.x - res.cx) / res.rx, (p.y - res.cy) / res.ry) - 1));
    const rms = Math.sqrt(resid.reduce((s, v) => s + v * v, 0) / resid.length);
    res.relResidual = rms;
    if (pass === 0) {
      const kept = pts.filter((_, i) => resid[i] <= 2.5 * rms + 1e-9);
      if (kept.length < 12 || kept.length === pts.length) break;
      pts = kept;
    }
  }
  const sectors = new Set(pts.map((p) => Math.floor(((Math.atan2(p.y - res.cy, p.x - res.cx) * RAD + 360) % 360) / 30)));
  res.coverage = sectors.size / 12;
  res.ratio = res.rx / res.ry;
  return res;
}

function solveN(A, b) {
  const n = b.length, M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/** Vertice della parabola per tre campioni equidistanti (y0, y1, y2): offset in [-0.5, 0.5] e valore. */
export function parabolicPeak(y0, y1, y2) {
  const den = y0 - 2 * y1 + y2;
  if (!Number.isFinite(den) || Math.abs(den) < 1e-12) return { offset: 0, value: y1 };
  const off = Math.max(-0.5, Math.min(0.5, (0.5 * (y0 - y2)) / den));
  return { offset: off, value: y1 - 0.25 * (y0 - y2) * off };
}

/** Interpola linearmente i buchi (null) fino a maxGap campioni. Lavora su array di numeri. */
export function fillGaps(arr, maxGap = 6) {
  const out = arr.slice();
  let i = 0;
  while (i < out.length) {
    if (out[i] == null || Number.isNaN(out[i])) {
      let j = i;
      while (j < out.length && (out[j] == null || Number.isNaN(out[j]))) j++;
      const gap = j - i;
      if (i > 0 && j < out.length && gap <= maxGap) {
        const a = out[i - 1], b = out[j];
        for (let k = i; k < j; k++) out[k] = a + (b - a) * ((k - i + 1) / (gap + 1));
      } else {
        for (let k = i; k < j; k++) out[k] = null;
      }
      i = j;
    } else i++;
  }
  return out;
}

const SG = {
  5: [-3, 12, 17, 12, -3].map((c) => c / 35),
  7: [-2, 3, 6, 7, 6, 3, -2].map((c) => c / 21),
  9: [-21, 14, 39, 54, 59, 54, 39, 14, -21].map((c) => c / 231),
};

/** Filtro Savitzky-Golay quadratico a fase zero: preserva i picchi (estensione massima del ginocchio). */
export function savgol(arr, win = 5) {
  const c = SG[win];
  if (!c) return arr.slice();
  const h = (win - 1) / 2;
  const out = arr.slice();
  for (let i = 0; i < arr.length; i++) {
    if (arr[i] == null) continue;
    let ok = true, s = 0;
    for (let k = -h; k <= h; k++) {
      const v = arr[i + k];
      if (v == null) { ok = false; break; }
      s += c[k + h] * v;
    }
    if (ok) out[i] = s;
  }
  return out;
}

export function mean(a) {
  const v = a.filter((x) => x != null && Number.isFinite(x));
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : NaN;
}
export function sd(a) {
  const v = a.filter((x) => x != null && Number.isFinite(x));
  if (v.length < 2) return 0;
  const m = mean(v);
  return Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1));
}
export function median(a) {
  const v = a.filter((x) => x != null && Number.isFinite(x)).sort((x, y) => x - y);
  if (!v.length) return NaN;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}
export function percentile(a, p) {
  const v = a.filter((x) => x != null && Number.isFinite(x)).sort((x, y) => x - y);
  if (!v.length) return NaN;
  const idx = (v.length - 1) * p;
  const lo = Math.floor(idx), hi = Math.ceil(idx);
  return v[lo] + (v[hi] - v[lo]) * (idx - lo);
}
export function stats(a) {
  const v = a.filter((x) => x != null && Number.isFinite(x));
  return { mean: mean(v), sd: sd(v), n: v.length, min: v.length ? Math.min(...v) : NaN, max: v.length ? Math.max(...v) : NaN };
}

/** Minimi/massimi locali con distanza minima e prominenza minima. */
export function findPeaks(arr, { minDistance = 5, prominence = 0, type = 'max' } = {}) {
  const s = type === 'max' ? arr : arr.map((v) => (v == null ? null : -v));
  const cand = [];
  for (let i = 1; i < s.length - 1; i++) {
    if (s[i] == null || s[i - 1] == null || s[i + 1] == null) continue;
    if (s[i] >= s[i - 1] && s[i] > s[i + 1]) {
      // prominenza: differenza con il minimo nella finestra ±minDistance
      let lo = Infinity;
      for (let k = Math.max(0, i - minDistance); k <= Math.min(s.length - 1, i + minDistance); k++) if (s[k] != null) lo = Math.min(lo, s[k]);
      if (s[i] - lo >= prominence) cand.push(i);
    }
  }
  // sopprime i picchi troppo vicini tenendo il più alto
  cand.sort((a, b) => s[b] - s[a]);
  const taken = [];
  for (const i of cand) if (taken.every((j) => Math.abs(j - i) >= minDistance)) taken.push(i);
  return taken.sort((a, b) => a - b);
}

/** Angolo (gradi) normalizzato 0..360. */
export const wrap360 = (a) => ((a % 360) + 360) % 360;
/** Differenza angolare minima con segno (-180..180]. */
export const angDiff = (a, b) => {
  let d = wrap360(a - b);
  if (d > 180) d -= 360;
  return d;
};
