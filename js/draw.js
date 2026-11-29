// Disegno: overlay sul video e grafici su canvas (senza librerie esterne).
import { sideIndices, angleAt, RAD } from './geometry.js';

export const COLORS = {
  leg: '#3dd6c4', upper: '#ffb547', torso: '#ff7a59', crank: '#8aa4ff', plumb: '#f4f5f7',
  ok: '#4ade80', warn: '#fbbf24', bad: '#f87171', text: '#f4f5f7', grid: 'rgba(255,255,255,0.08)',
  left: '#60a5fa', right: '#f472b6',
};

const POSE_EDGES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [27, 29], [29, 31], [27, 31], [24, 26], [26, 28], [28, 30], [30, 32], [28, 32]];

function lw(ctx) { return Math.max(2, ctx.canvas.width / 480); }

/** Scheletro grezzo (anteprima, webcam). */
export function drawRawPose(ctx, lm) {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  if (!lm) return;
  const w = lw(ctx);
  ctx.lineWidth = w; ctx.strokeStyle = 'rgba(61,214,196,0.9)';
  for (const [a, b] of POSE_EDGES) {
    if (lm[a].v < 0.3 || lm[b].v < 0.3) continue;
    ctx.beginPath(); ctx.moveTo(lm[a].x, lm[a].y); ctx.lineTo(lm[b].x, lm[b].y); ctx.stroke();
  }
  ctx.fillStyle = '#fff';
  for (const i of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]) {
    if (lm[i].v < 0.3) continue;
    ctx.beginPath(); ctx.arc(lm[i].x, lm[i].y, w * 1.4, 0, Math.PI * 2); ctx.fill();
  }
}

/** Angolo live per l'anteprima webcam: ritorna {knee, hip} del lato più visibile. */
export function liveAngles(lm) {
  if (!lm) return null;
  const side = (lm[23].v + lm[25].v + lm[27].v) >= (lm[24].v + lm[26].v + lm[28].v) ? 'left' : 'right';
  const ix = sideIndices(side);
  return {
    side,
    knee: 180 - angleAt(lm[ix.hip], lm[ix.knee], lm[ix.ankle]),
    hip: angleAt(lm[ix.shoulder], lm[ix.hip], lm[ix.knee]),
  };
}

function line(ctx, a, b, color, width) {
  if (!a || !b) return;
  ctx.strokeStyle = color; ctx.lineWidth = width;
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
}
function dot(ctx, p, r, color = '#fff') {
  if (!p) return;
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
}
function label(ctx, p, text, color = COLORS.text, dx = 12, dy = -12) {
  if (!p) return;
  const fs = Math.max(14, ctx.canvas.width / 60);
  ctx.font = `600 ${fs}px Inter, system-ui, sans-serif`;
  const w = ctx.measureText(text).width;
  ctx.fillStyle = 'rgba(10,12,16,0.78)';
  roundRect(ctx, p.x + dx - fs * 0.3, p.y + dy - fs, w + fs * 0.6, fs * 1.35, fs * 0.3); ctx.fill();
  ctx.fillStyle = color; ctx.fillText(text, p.x + dx, p.y + dy);
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function arc(ctx, a, b, c, color) {
  if (!a || !b || !c) return;
  const r = Math.max(28, ctx.canvas.width / 40);
  const a1 = Math.atan2(a.y - b.y, a.x - b.x), a2 = Math.atan2(c.y - b.y, c.x - b.x);
  let d = a2 - a1; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
  ctx.strokeStyle = color; ctx.lineWidth = lw(ctx) * 0.8;
  ctx.beginPath(); ctx.arc(b.x, b.y, r, a1, a1 + d, d < 0); ctx.stroke();
}

/** Overlay analitico vista laterale per il frame i. */
export function drawSagittal(ctx, res, i, status = {}) {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  const p = res.points[i];
  if (!p) return;
  const w = lw(ctx);
  const S = res.series;
  // pedivella
  if (res.bb) {
    ctx.setLineDash([w * 3, w * 3]);
    ctx.strokeStyle = 'rgba(138,164,255,0.55)'; ctx.lineWidth = w * 0.7;
    // con lo sbieco corretto il cerchio nel piano della bici appare come un'ellisse nell'immagine
    const yq = res.yaw?.correct ? res.yaw.q : 1;
    const rx = res.circle.r * (res.yaw?.axis === 'x' ? yq : 1), ry = res.circle.r * (res.yaw?.axis === 'y' ? yq : 1);
    ctx.beginPath(); ctx.ellipse(res.bb.x, res.bb.y, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    const sp = res.circleSource === 'spindle' ? p.spindle : p.ankle;
    line(ctx, res.bb, sp, COLORS.crank, w * 1.2);
    dot(ctx, res.bb, w * 2, COLORS.crank);
  }
  // segmenti
  line(ctx, p.hip, p.shoulder, COLORS.torso, w * 1.6);
  line(ctx, p.shoulder, p.elbow, COLORS.upper, w * 1.4);
  line(ctx, p.elbow, p.wrist, COLORS.upper, w * 1.4);
  line(ctx, p.hip, p.knee, COLORS.leg, w * 1.8);
  line(ctx, p.knee, p.ankle, COLORS.leg, w * 1.8);
  line(ctx, p.ankle, p.heel, COLORS.leg, w);
  line(ctx, p.heel, p.foot, COLORS.leg, w);
  for (const k of ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle', 'heel', 'foot']) dot(ctx, p[k], w * 1.6);
  dot(ctx, p.spindle, w * 2, COLORS.crank);

  // filo a piombo dal ginocchio (utile a ore 3)
  const c = S.crank[i];
  if (c != null && Math.abs(c - 90) < 12 && p.knee) {
    ctx.setLineDash([w * 2, w * 2]);
    line(ctx, p.knee, { x: p.knee.x, y: (res.bb?.y ?? p.knee.y) + (res.circle?.r ?? 100) * 1.2 }, COLORS.plumb, w * 0.8);
    ctx.setLineDash([]);
    if (res.mmPerPx && S.kops[i] != null) label(ctx, { x: p.knee.x, y: p.spindle.y }, `KOPS ${(S.kops[i] * res.mmPerPx).toFixed(0)} mm`, COLORS.plumb, 10, 30);
  }

  // archi e valori
  arc(ctx, p.hip, p.knee, p.ankle, COLORS.leg);
  arc(ctx, p.shoulder, p.hip, p.knee, COLORS.torso);
  arc(ctx, p.shoulder, p.elbow, p.wrist, COLORS.upper);
  const col = (k) => (status[k] === 'ok' ? COLORS.ok : status[k] === 'low' || status[k] === 'high' ? COLORS.warn : COLORS.text);
  if (S.kneeFlex[i] != null) label(ctx, p.knee, `Ginocchio ${S.kneeFlex[i].toFixed(0)}°`, col('kneeExt'), res.facing * 18 - (res.facing < 0 ? 150 : 0));
  if (S.hip[i] != null) label(ctx, p.hip, `Anca ${S.hip[i].toFixed(0)}°`, col('hipMin'), -res.facing * 120 - 20, 10);
  if (S.torso[i] != null) label(ctx, p.shoulder, `Busto ${S.torso[i].toFixed(0)}°`, col('torso'), -60, -24);
  if (S.elbowFlex[i] != null) label(ctx, p.elbow, `Gomito ${S.elbowFlex[i].toFixed(0)}°`, col('elbowFlex'), 10, 34);
  if (S.ankle[i] != null) label(ctx, p.ankle, `Caviglia ${S.ankle[i].toFixed(0)}°`, COLORS.text, -res.facing * 140 - 10, 36);
  if (c != null && res.bb) label(ctx, res.bb, `${c.toFixed(0)}°`, COLORS.crank, 14, 28);
}

/** Overlay vista frontale. */
export function drawFrontal(ctx, res, i) {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  const p = res.points[i];
  if (!p) return;
  const w = lw(ctx);
  // traccia del ginocchio negli ultimi ~1,5 s
  const span = Math.round(res.fps * 1.5);
  for (const [L, color] of [['l', COLORS.left], ['r', COLORS.right]]) {
    ctx.strokeStyle = color; ctx.lineWidth = w; ctx.globalAlpha = 0.7;
    ctx.beginPath();
    let started = false;
    for (let k = Math.max(0, i - span); k <= i; k++) {
      const q = res.points[k]?.[L + 'Knee'];
      if (!q) continue;
      if (!started) { ctx.moveTo(q.x, q.y); started = true; } else ctx.lineTo(q.x, q.y);
    }
    ctx.stroke(); ctx.globalAlpha = 1;
    // linea anca–caviglia di riferimento
    ctx.setLineDash([w * 2, w * 2]);
    line(ctx, p[L + 'Hip'], p[L + 'Ankle'], 'rgba(255,255,255,0.6)', w * 0.8);
    ctx.setLineDash([]);
    line(ctx, p[L + 'Hip'], p[L + 'Knee'], color, w * 1.6);
    line(ctx, p[L + 'Knee'], p[L + 'Ankle'], color, w * 1.6);
    line(ctx, p[L + 'Ankle'], p[L + 'Foot'], color, w);
    for (const k of ['Hip', 'Knee', 'Ankle', 'Foot']) dot(ctx, p[L + k], w * 1.6);
  }
  line(ctx, p.lHip, p.rHip, COLORS.torso, w * 1.6);
  line(ctx, p.lShoulder, p.rShoulder, COLORS.upper, w * 1.4);
  const pel = res.pelvis.series[i];
  if (pel != null && p.lHip && p.rHip) label(ctx, { x: (p.lHip.x + p.rHip.x) / 2, y: p.lHip.y }, `Bacino ${pel.toFixed(1)}°`, COLORS.text, -50, -18);
}

// ---------------------------------------------------------------------------------------------
// Grafici
// ---------------------------------------------------------------------------------------------
function setupCanvas(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const W = Math.max(200, rect.width), H = Math.max(140, rect.height);
  canvas.width = W * dpr; canvas.height = H * dpr;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  return { ctx, W, H };
}

/**
 * Grafico a linee: series = [{y:[], sd:[], color, label}], x = [] ; band = [lo,hi] range obiettivo.
 */
export function lineChart(canvas, { x, series, band = null, xLabel = '', yLabel = '', xTicks = null, cursorX = null, markers = [] }) {
  const { ctx, W, H } = setupCanvas(canvas);
  const m = { l: 44, r: 12, t: 14, b: 32 };
  const all = [];
  for (const s of series) s.y.forEach((v, k) => { if (v != null) { all.push(v + (s.sd?.[k] || 0)); all.push(v - (s.sd?.[k] || 0)); } });
  if (band) all.push(...band);
  if (!all.length) { ctx.fillStyle = '#8b93a3'; ctx.font = '13px Inter, system-ui'; ctx.fillText('Dati non disponibili', 12, H / 2); return; }
  let y0 = Math.min(...all), y1 = Math.max(...all);
  const pad = (y1 - y0) * 0.1 || 5; y0 -= pad; y1 += pad;
  const xmin = Math.min(...x), xmax = Math.max(...x);
  const X = (v) => m.l + ((v - xmin) / (xmax - xmin || 1)) * (W - m.l - m.r);
  const Y = (v) => H - m.b - ((v - y0) / (y1 - y0)) * (H - m.t - m.b);
  // griglia
  ctx.strokeStyle = COLORS.grid; ctx.lineWidth = 1; ctx.fillStyle = '#8b93a3'; ctx.font = '11px Inter, system-ui';
  const step = niceStep((y1 - y0) / 4);
  for (let v = Math.ceil(y0 / step) * step; v <= y1; v += step) {
    ctx.beginPath(); ctx.moveTo(m.l, Y(v)); ctx.lineTo(W - m.r, Y(v)); ctx.stroke();
    ctx.fillText(v.toFixed(0), 6, Y(v) + 4);
  }
  const ticks = xTicks || [xmin, (xmin + xmax) / 2, xmax].map((v) => ({ v, t: v.toFixed(0) }));
  for (const tk of ticks) { ctx.fillText(tk.t, X(tk.v) - 8, H - m.b + 16); }
  if (xLabel) ctx.fillText(xLabel, W - m.r - ctx.measureText(xLabel).width, H - 4);
  if (yLabel) ctx.fillText(yLabel, m.l + 4, m.t + 2);
  // banda obiettivo
  if (band) {
    ctx.fillStyle = 'rgba(74,222,128,0.10)';
    ctx.fillRect(m.l, Y(band[1]), W - m.l - m.r, Y(band[0]) - Y(band[1]));
    ctx.strokeStyle = 'rgba(74,222,128,0.45)'; ctx.setLineDash([4, 4]);
    for (const b of band) { ctx.beginPath(); ctx.moveTo(m.l, Y(b)); ctx.lineTo(W - m.r, Y(b)); ctx.stroke(); }
    ctx.setLineDash([]);
  }
  for (const mk of markers) {
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.beginPath(); ctx.moveTo(X(mk.v), m.t); ctx.lineTo(X(mk.v), H - m.b); ctx.stroke();
    ctx.fillStyle = '#8b93a3'; ctx.fillText(mk.t, X(mk.v) + 3, m.t + 10);
  }
  for (const s of series) {
    if (s.sd) {
      ctx.fillStyle = hexA(s.color, 0.18);
      ctx.beginPath();
      let first = true;
      s.y.forEach((v, k) => { if (v == null) return; const px = X(x[k]), py = Y(v + s.sd[k]); first ? ctx.moveTo(px, py) : ctx.lineTo(px, py); first = false; });
      for (let k = s.y.length - 1; k >= 0; k--) { if (s.y[k] == null) continue; ctx.lineTo(X(x[k]), Y(s.y[k] - s.sd[k])); }
      ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = s.color; ctx.lineWidth = 2; ctx.beginPath();
    let first = true;
    s.y.forEach((v, k) => { if (v == null) { first = true; return; } const px = X(x[k]), py = Y(v); first ? ctx.moveTo(px, py) : ctx.lineTo(px, py); first = false; });
    ctx.stroke();
    if (s.points) { ctx.fillStyle = s.color; s.y.forEach((v, k) => { if (v != null) { ctx.beginPath(); ctx.arc(X(x[k]), Y(v), 3, 0, Math.PI * 2); ctx.fill(); } }); }
  }
  if (cursorX != null) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(X(cursorX), m.t); ctx.lineTo(X(cursorX), H - m.b); ctx.stroke(); }
  // legenda
  let lx = m.l + 8;
  ctx.font = '11px Inter, system-ui';
  for (const s of series) {
    if (!s.label) continue;
    ctx.fillStyle = s.color; ctx.fillRect(lx, m.t + 2, 10, 3);
    ctx.fillStyle = '#c9ced8'; ctx.fillText(s.label, lx + 14, m.t + 7);
    lx += ctx.measureText(s.label).width + 30;
  }
}

/** Traiettoria del ginocchio vista da davanti (x laterale, y verticale). */
export function pathChart(canvas, paths, unit) {
  const { ctx, W, H } = setupCanvas(canvas);
  const pts = paths.flatMap((p) => p.pts.filter(Boolean));
  if (!pts.length) return;
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const half = Math.max((Math.max(...xs) - Math.min(...xs)) / 2, (Math.max(...ys) - Math.min(...ys)) / 2) * 1.15 || 1;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const s = Math.min(W, H) / 2 / half;
  const X = (v) => W / 2 + (v - cx) * s, Y = (v) => H / 2 + (v - cy) * s;
  ctx.strokeStyle = COLORS.grid; ctx.beginPath(); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, H); ctx.stroke();
  for (const p of paths) {
    ctx.strokeStyle = hexA(p.color, 0.8); ctx.lineWidth = 1.5; ctx.beginPath();
    let first = true;
    for (const q of p.pts) { if (!q) { first = true; continue; } first ? ctx.moveTo(X(q.x), Y(q.y)) : ctx.lineTo(X(q.x), Y(q.y)); first = false; }
    ctx.stroke();
    ctx.fillStyle = p.color; ctx.font = '11px Inter, system-ui';
  }
  ctx.fillStyle = '#8b93a3'; ctx.font = '11px Inter, system-ui';
  ctx.fillText(`← interno   esterno → (${unit})`, 8, H - 8);
  let lx = 8;
  for (const p of paths) { ctx.fillStyle = p.color; ctx.fillRect(lx, 8, 10, 3); ctx.fillStyle = '#c9ced8'; ctx.fillText(p.label, lx + 14, 13); lx += 90; }
}

function niceStep(raw) {
  const p = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const n = raw / p;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * p;
}
function hexA(hex, a) {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
}
export { RAD };
