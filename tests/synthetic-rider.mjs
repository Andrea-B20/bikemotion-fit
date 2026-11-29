// Generatore di un ciclista sintetico (landmark in pixel) con geometria nota.
import { angleAt } from '../js/geometry.js';
import { SPINDLE_RATIO } from '../js/analysis.js';

function gauss() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

/** Ciclista sintetico in vista laterale. facing = +1 (verso destra) o -1. */
export function makeRider({ fps = 60, seconds = 20, rpm = 90, hip = { x: 913, y: 365 }, facing = 1, noise = 0, crankPx = 100 } = {}) {
  const BB = { x: 1000, y: 800 };
  const T = 255, Sh = 249, Lf = 151;
  const frames = [], truth = [];
  for (let i = 0; i < fps * seconds; i++) {
    const t = i / fps;
    const phi = ((rpm / 60) * t * 360) % 360; // 0 = ore 12
    const legs = {};
    for (const [side, off] of [['R', 0], ['L', 180]]) {
      const a = ((phi + off) * Math.PI) / 180;
      const spindle = { x: BB.x + facing * crankPx * Math.sin(a), y: BB.y - crankPx * Math.cos(a) };
      const beta = ((12 + 10 * Math.sin(a - Math.PI / 3)) * Math.PI) / 180; // punta in giù
      const u = { x: facing * Math.cos(beta), y: Math.sin(beta) };
      const up = { x: facing * Math.sin(beta), y: -Math.cos(beta) };
      const heel = { x: spindle.x - SPINDLE_RATIO * Lf * u.x, y: spindle.y - SPINDLE_RATIO * Lf * u.y };
      const toe = { x: spindle.x + (1 - SPINDLE_RATIO) * Lf * u.x, y: spindle.y + (1 - SPINDLE_RATIO) * Lf * u.y };
      const ankle = { x: heel.x + 0.25 * Lf * u.x + 0.35 * Lf * up.x, y: heel.y + 0.25 * Lf * u.y + 0.35 * Lf * up.y };
      const H = { x: hip.x, y: hip.y };
      const dx = ankle.x - H.x, dy = ankle.y - H.y, d = Math.hypot(dx, dy);
      const aa = (T * T - Sh * Sh + d * d) / (2 * d), h = Math.sqrt(Math.max(0, T * T - aa * aa));
      const e = { x: dx / d, y: dy / d };
      const k1 = { x: H.x + aa * e.x - h * e.y, y: H.y + aa * e.y + h * e.x };
      const k2 = { x: H.x + aa * e.x + h * e.y, y: H.y + aa * e.y - h * e.x };
      const knee = facing * k1.x > facing * k2.x ? k1 : k2;
      legs[side] = { hip: H, knee, ankle, heel, toe, spindle };
    }
    const sh = { x: hip.x + facing * 300 * Math.cos((40 * Math.PI) / 180), y: hip.y - 300 * Math.sin((40 * Math.PI) / 180) };
    const el = { x: sh.x + facing * 60, y: sh.y + 160 };
    const wr = { x: el.x + facing * 150, y: el.y + 40 };
    const lm = Array.from({ length: 33 }, () => ({ x: 0, y: 0, v: 0 }));
    const put = (i, p, v) => { lm[i] = { x: p.x + noise * gauss(), y: p.y + noise * gauss(), v }; };
    // lato destro verso la telecamera (visibilità alta)
    put(12, sh, 0.95); put(14, el, 0.95); put(16, wr, 0.95);
    put(24, legs.R.hip, 0.95); put(26, legs.R.knee, 0.95); put(28, legs.R.ankle, 0.95); put(30, legs.R.heel, 0.9); put(32, legs.R.toe, 0.9);
    put(11, sh, 0.6); put(13, el, 0.5); put(15, wr, 0.5);
    put(23, legs.L.hip, 0.6); put(25, legs.L.knee, 0.5); put(27, legs.L.ankle, 0.5); put(29, legs.L.heel, 0.4); put(31, legs.L.toe, 0.4);
    put(0, { x: sh.x + facing * 80, y: sh.y - 60 }, 0.9);
    frames.push({ t, lm });
    truth.push(180 - angleAt(legs.R.hip, legs.R.knee, legs.R.ankle));
  }
  return { frames, truth, BB };
}

