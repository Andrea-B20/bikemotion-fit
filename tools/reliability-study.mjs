// Studio di affidabilità in simulazione (Monte Carlo).
// Ciclisti virtuali con anatomia, bici e stile di pedalata diversi e altezza sella "vera" nota;
// errori dei punti modellati come MediaPipe (senza adesivi) o come adesivi applicati a mano.
// Domande: quanto sono precise le misure? le decisioni sulla sella sono giuste? seguendo l'app
// la sella arriva davvero nel range? È meglio di una formula statica con il metro?
// Esecuzione: node tools/reliability-study.mjs [--quick]
import { analyzeSagittal } from '../js/analysis.js';
import { combineReport } from '../js/report.js';

const QUICK = process.argv.includes('--quick');
const N = QUICK ? 60 : 300;

// ------------------------------------------------------------------ numeri casuali riproducibili
let seed = 12345;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const gauss = () => { let u = 0; while (!u) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd()); };
const N0 = (sd) => gauss() * sd;
const U = (a, b) => a + (b - a) * rnd();
const v2 = (sd) => ({ x: N0(sd), y: N0(sd) });

const RAD = Math.PI / 180;
const STA = 73.5, CRANK = 172.5;
let HIP_UP = 85;
let SHARED_KNEE_X = 0; // mm: scostamento del punto del ginocchio uguale per tutti i ciclisti (MediaPipe)
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const mul = (a, k) => ({ x: a.x * k, y: a.y * k });
const len = (a) => Math.hypot(a.x, a.y);
const angleAt = (a, b, c) => { const u = sub(a, b), v = sub(c, b); return Math.acos(Math.max(-1, Math.min(1, (u.x * v.x + u.y * v.y) / (len(u) * len(v))))) / RAD; };

// ------------------------------------------------------------------ ciclista virtuale (mm, x avanti, y su, MC in 0,0)
function makeRiderModel() {
  const H = U(1600, 1950);
  const r = {
    H,
    T: 0.245 * H * (1 + N0(0.03)), S: 0.246 * H * (1 + N0(0.03)), Lf: 0.152 * H,
    beta0: 14 + N0(5), ankA: 10 + N0(3), // stile di caviglia: inclinazione media del piede e ampiezza
    cleat: N0(8), stack: 20 + N0(4), ankleIn: { x: -0.45 * 0.152 * H + N0(8), y: 85 + N0(8) },
    // centro dell'anca rispetto alla sommità della sella (bacino inclinato in avanti sulla sella):
    // tarato perché la formula di LeMond dia in media ≈ 33° di flessione dinamica, come in letteratura
    hipOff: { x: 10 + N0(10), y: HIP_UP + N0(10) }, torso: 40 + N0(6), torsoL: 0.288 * H, ua: 0.186 * H, fa: 0.146 * H,
  };
  // cavallo misurato con il metro: altezza del trocantere (coscia + gamba + caviglia) meno ≈ 6% della statura
  r.inseam = r.T + r.S + 0.039 * H - 0.06 * H + N0(10);
  r.hRef = 0.883 * r.inseam;
  return r;
}

/** Posizioni vere dei punti per altezza sella h, angolo di pedivella phi (° da ore 12), compensazione caviglia c (°/mm). */
function pose(r, h, phi, c) {
  const sd = { x: -h * Math.cos(STA * RAD), y: h * Math.sin(STA * RAD) };
  const hip = add(sd, r.hipOff);
  const a = phi * RAD;
  const spindle = { x: CRANK * Math.sin(a), y: CRANK * Math.cos(a) };
  // il piede si inclina di più (punta in giù) quando la sella è alta: compensazione con la caviglia
  const beta = (r.beta0 + c * (h - r.hRef) + r.ankA * Math.sin(a - 60 * RAD)) * RAD;
  const u = { x: Math.cos(beta), y: -Math.sin(beta) }, n = { x: Math.sin(beta), y: Math.cos(beta) };
  const spF = { x: r.cleat, y: -r.stack };
  const O = sub(spindle, add(mul(u, spF.x), mul(n, spF.y)));
  const P = (q) => add(O, add(mul(u, q.x), mul(n, q.y)));
  const ankle = P(r.ankleIn), heel = P({ x: -0.7 * r.Lf, y: 0 }), toe = P({ x: 0.3 * r.Lf, y: 0 });
  const d = sub(ankle, hip), dl = len(d);
  if (dl >= r.T + r.S - 0.5) return null; // gamba tesa: posizione impossibile
  const aa = (r.T * r.T - r.S * r.S + dl * dl) / (2 * dl), hh = Math.sqrt(Math.max(0, r.T * r.T - aa * aa));
  const e = mul(d, 1 / dl);
  const k1 = { x: hip.x + aa * e.x - hh * e.y, y: hip.y + aa * e.y + hh * e.x };
  const k2 = { x: hip.x + aa * e.x + hh * e.y, y: hip.y + aa * e.y - hh * e.x };
  const knee = k1.x > k2.x ? k1 : k2;
  const sh = add(hip, { x: r.torsoL * Math.cos(r.torso * RAD), y: r.torsoL * Math.sin(r.torso * RAD) });
  const el = add(sh, { x: r.ua * Math.cos(-75 * RAD), y: r.ua * Math.sin(-75 * RAD) });
  const wr = add(el, { x: r.fa * Math.cos(-15 * RAD), y: r.fa * Math.sin(-15 * RAD) });
  return { hip, knee, ankle, heel, toe, spindle, sh, el, wr, head: add(sh, { x: 90, y: 110 }) };
}

/** Flessione minima vera del ginocchio (definizione con i reperi ossei). */
function trueKneeExt(r, h, c) {
  let m = Infinity;
  for (let p = 0; p < 360; p += 1) { const q = pose(r, h, p, c); if (!q) return -Infinity; m = Math.min(m, 180 - angleAt(q.hip, q.knee, q.ankle)); }
  return m;
}
/** Altezza sella che porta la flessione minima vera a `target` gradi (bisezione). */
function heightFor(r, target, c) {
  let lo = r.hRef - 260, hi = r.hRef + 200;
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; const k = trueKneeExt(r, mid, c); if (k > target) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

// ------------------------------------------------------------------ errori dei punti
// Senza adesivi (MediaPipe): scostamento sistematico per punto (metà legato alla persona e
// all'abbigliamento, uguale tra sessioni; metà diverso a ogni ripresa) + una parte che cambia con la fase
// + tremolio. Valori scelti in modo che l'errore sul ginocchio sia nell'intervallo pubblicato (3–9°).
const ML_SD = { hip: 20, knee: 14, ankle: 12, heel: 18, toe: 18, sh: 15, el: 15, wr: 12 };
// Con adesivi: errore di posizionamento del dito (a ogni sessione) + pelle che scorre sul trocantere.
const MK_SD = { hip: 10, knee: 6, ankle: 4, sh: 6, el: 5, wr: 4 };
const KEYS = ['hip', 'knee', 'ankle', 'heel', 'toe', 'sh', 'el', 'wr'];

function personBias() { return Object.fromEntries(KEYS.map((k) => [k, v2(ML_SD[k] / Math.SQRT2)])); }

function sessionErrors(markers, pb) {
  const e = {};
  for (const k of KEYS) {
    const sess = v2(ML_SD[k] / Math.SQRT2);
    const shared = k === 'knee' ? { x: SHARED_KNEE_X, y: 0 } : { x: 0, y: 0 }; // errore comune a tutti (scenario)
    e[k] = { bias: add(add(pb[k], sess), shared), phase: v2(5), phase0: rnd() * 360, jit: k === 'heel' || k === 'toe' ? 9 : 5 };
    if (markers && MK_SD[k]) e[k] = { bias: v2(MK_SD[k]), phase: k === 'hip' ? { x: 4, y: 9 } : { x: 0, y: 0 }, phase0: rnd() * 360, jit: 1.5 };
  }
  e.crank = v2(2);
  e.crankD = U(30, 50); // distanza adesivo–perno, non comunicata all'app (la stima da sola)
  e.crankHide = U(10, 45); // tratto del giro in cui l'adesivo è coperto dalla scarpa (± gradi attorno a ore 6)
  return e;
}

// indici MediaPipe
const IDX = {
  right: { sh: 12, el: 14, wr: 16, hip: 24, knee: 26, ankle: 28, heel: 30, toe: 32 },
  left: { sh: 11, el: 13, wr: 15, hip: 23, knee: 25, ankle: 27, heel: 29, toe: 31 },
};

/** Una ripresa laterale simulata: fotogrammi nel formato dell'analisi. */
function shoot(r, h, c, { side = 'right', markers = false, crankSticker = markers, err, yaw = 0, fps = 30, seconds = 12, rpm = 88 } = {}) {
  const s = 0.62, facing = side === 'right' ? 1 : -1, cy = Math.cos(yaw * RAD);
  const toPx = (p) => ({ x: 960 + facing * p.x * s * cy, y: 760 - p.y * s });
  const frames = [];
  const phi0 = rnd() * 360;
  for (let i = 0; i < fps * seconds; i++) {
    const t = i / fps, phi = phi0 + (rpm / 60) * 360 * t;
    const near = pose(r, h, phi, c), far = pose(r, h, phi + 180, c);
    if (!near || !far) return null;
    const lm = Array.from({ length: 33 }, () => ({ x: 0, y: 0, v: 0 }));
    const nIdx = IDX[side], fIdx = IDX[side === 'right' ? 'left' : 'right'];
    for (const k of KEYS) {
      const E = err[k];
      const ph = Math.cos((phi + E.phase0) * RAD);
      const w = add(near[k], add(E.bias, add({ x: E.phase.x * ph, y: E.phase.y * ph }, v2(E.jit))));
      const p = toPx(w);
      lm[nIdx[k]] = { x: p.x, y: p.y, v: 0.95, marker: markers && !!MK_SD[k] };
      const fw = add(far[k], v2(12));
      const fp = toPx(fw);
      lm[fIdx[k]] = { x: fp.x, y: fp.y, v: 0.5 };
    }
    const hd = toPx(near.head); lm[0] = { x: hd.x, y: hd.y, v: 0.9 };
    const f = { t, lm };
    if (markers) {
      f.mk = { hits: crankSticker ? 7 : 6, expected: 7 };
      // adesivo sulla faccia esterna della pedivella a err.crankD mm dal perno, verso il movimento centrale
      // intorno a ore 6 l'adesivo passa dietro la scarpa per ±err.crankHide gradi
      const hidden = Math.abs((((phi % 360) + 360) % 360) - 180) < err.crankHide;
      if (crankSticker && !hidden) f.extra = { crank: toPx(add(mul(near.spindle, 1 - err.crankD / CRANK), add(err.crank, v2(1.5)))) };
    }
    frames.push(f);
  }
  return frames;
}

// ------------------------------------------------------------------ statistiche
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const sdv = (a) => { const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
const pct = (a, p) => { const v = [...a].sort((x, y) => x - y); return v[Math.min(v.length - 1, Math.floor(p * v.length))]; };
const f1 = (v) => v.toFixed(1), f0 = (v) => v.toFixed(0), pc = (v) => `${(100 * v).toFixed(0)}%`;
const md = [];
const out = (s = '') => { console.log(s); md.push(s); };

const OPTS = { crankLengthMm: CRANK, seatTubeDeg: STA, kneeTarget: [30, 40] };
const MODES = [
  { key: 'markers', label: 'Con adesivi (+ pedivella)', markers: true },
  { key: 'markerless', label: 'Senza adesivi', markers: false },
];

/** Analizza una sessione completa (DX + SX) e ritorna report e misure. */
function session(r, h, c, mode, pb, { yawMax = 12 } = {}) {
  const views = {};
  for (const side of ['right', 'left']) {
    const err = sessionErrors(mode.markers, pb);
    const fr = shoot(r, h, c, { side, markers: mode.markers, err, yaw: U(0, yawMax), rpm: U(80, 95) });
    if (!fr) return null;
    views['side_' + side] = analyzeSagittal(fr, { ...OPTS, side });
  }
  const rep = combineReport(views, 'road_race', 'high');
  const action = rep.actions.find((a) => a.area === 'Altezza sella');
  const knee = mean(Object.values(rep.knee));
  return { rep, views, level: action?.level, suggested: rep.saddle?.suggested, move: rep.saddle?.move ?? 0, knee, certain: rep.saddle?.certain };
}

// ------------------------------------------------------------------ 1. accuratezza e ripetibilità
out('# Studio di affidabilità in simulazione');
out('');
out(`Generato da \`tools/reliability-study.mjs\` (${N} ciclisti virtuali per prova, seme fisso, ${QUICK ? 'versione rapida' : 'versione completa'}).`);
out('');
out('## 1. Accuratezza e ripetibilità delle misure');
out('');
out('Ciclisti con flessione del ginocchio vera tra 22° e 48°, compensazione con la caviglia, ripresa entro 12° di sbieco (quello che lascia passare la guida dal vivo). Media dei due lati.');
out('');
out('| Modalità | Errore medio ginocchio | Deviazione standard | 95% degli errori entro | Errore sella (DS) | Ripetibilità ginocchio (DS tra due sessioni) | Variazione minima rilevabile |');
out('|---|---|---|---|---|---|---|');
const C = 0.10; // compensazione caviglia, °/mm
const acc = {};
for (const mode of MODES) {
  const eK = [], eS = [], rep = [];
  let n = 0;
  while (n < N) {
    const r = makeRiderModel();
    const target = U(22, 48);
    const h = heightFor(r, target, C);
    const truth = trueKneeExt(r, h, C);
    const pb = personBias();
    const s1 = session(r, h, C, mode, pb), s2 = session(r, h, C, mode, pb);
    if (!s1 || !s2 || !Number.isFinite(s1.knee) || !Number.isFinite(s2.knee)) continue;
    eK.push(s1.knee - truth);
    const needed = heightFor(r, 35, C) - h; // modifica vera per centrare il range
    if (Number.isFinite(s1.rep.saddle?.average)) eS.push(s1.rep.saddle.average - needed);
    rep.push(s2.knee - s1.knee);
    n++;
  }
  const sdc = 1.96 * sdv(rep);
  acc[mode.key] = { bias: mean(eK), sd: sdv(eK), p95: pct(eK.map(Math.abs), 0.95), sdS: sdv(eS), biasS: mean(eS), rep: sdv(rep) / Math.SQRT2, sdc };
  out(`| ${mode.label} | ${f1(mean(eK))}° | ${f1(sdv(eK))}° | ±${f1(pct(eK.map(Math.abs), 0.95))}° | ${f0(mean(eS))} ± ${f0(sdv(eS))} mm | ${f1(sdv(rep) / Math.SQRT2)}° | ${f1(sdc)}° |`);
}
out('');

// ------------------------------------------------------------------ 2. decisioni sulla sella
out('## 2. Le decisioni sulla sella sono giuste?');
out('');
out('Per ogni ciclista l\'app dice "alza", "abbassa", "da verificare" o "ok". Si confronta con la verità (range 30–40°).');
out('');
out('| Modalità | Verità | n | Azione nella direzione giusta | Azione nella direzione sbagliata | "Da verificare" | "Ok" |');
out('|---|---|---|---|---|---|---|');
const dec = {};
for (const mode of MODES) {
  const bins = { high: [], ok: [], low: [], edgeHigh: [], edgeLow: [] };
  let n = 0;
  while (n < N) {
    const r = makeRiderModel();
    const target = U(18, 52);
    const h = heightFor(r, target, C);
    const truth = trueKneeExt(r, h, C);
    const s = session(r, h, C, mode, personBias());
    if (!s) continue;
    const dir = s.level === 'action' ? (s.suggested > 0 ? 'raise' : 'lower') : s.level === 'consider' ? 'consider' : 'ok';
    const cat = truth < 27 ? 'high' : truth > 43 ? 'low' : truth >= 30 && truth <= 40 ? 'ok' : truth < 30 ? 'edgeHigh' : 'edgeLow';
    (bins[cat] ||= []).push({ dir, truth, move: s.move });
    n++;
  }
  dec[mode.key] = bins;
  const row = (name, list, good, bad) => {
    if (!list.length) return;
    const c = (d) => list.filter((x) => x.dir === d).length / list.length;
    out(`| ${mode.label} | ${name} | ${list.length} | ${good ? pc(c(good)) : '–'} | ${bad ? pc(c(bad)) : pc(c('raise') + c('lower'))} | ${pc(c('consider'))} | ${pc(c('ok'))} |`);
  };
  row('sella alta (ginocchio < 27°)', bins.high, 'lower', 'raise');
  row('appena alta (27–30°)', bins.edgeHigh, 'lower', 'raise');
  row('sella giusta (30–40°)', bins.ok, null, null);
  row('appena bassa (40–43°)', bins.edgeLow, 'raise', 'lower');
  row('sella bassa (ginocchio > 43°)', bins.low, 'raise', 'lower');
  // modifica proposta a chi ha già la sella giusta: quanto lo porta fuori range?
  const okMoves = bins.ok.filter((x) => Math.abs(x.move) >= 3).length / Math.max(1, bins.ok.length);
  dec[mode.key].okMoves = okMoves;
}
out('');
out('Per "sella giusta" la colonna "direzione sbagliata" indica qualsiasi modifica proposta come certa ("da fare"). Le modifiche "da valutare" per centrare il range sono nella colonna "Da verificare".');
out('');

// ------------------------------------------------------------------ 3. ciclo di correzione
out('## 3. Seguendo l\'app, la sella arriva nel range?');
out('');
out('Ciclisti con sella sbagliata di 15–45 mm (in alto o in basso). L\'utente applica la modifica proposta, al massimo 10 mm per volta come consiglia l\'app, e rifà le riprese, fino a 6 sessioni. L\'errore legato alla persona (abbigliamento, corporatura) resta uguale tra le sessioni.');
out('');
out('| Modalità | Regola | Caviglia compensa | Arrivo nel range 30–40° | Arrivo entro 33–37° | Errore finale (mediana) | Sessioni (media) | Peggiorati | Usciti dal range |');
out('|---|---|---|---|---|---|---|---|---|');
const loop = {};
for (const mode of MODES) for (const policy of ['vecchia', 'nuova']) for (const c of [C, 0]) {
  let inEnd = 0, tight = 0, worse = 0, exited = 0, iters = [], finalErr = [], n = 0;
  while (n < N) {
    const r = makeRiderModel();
    const hOpt = heightFor(r, 35, c);
    let h = hOpt + (rnd() < 0.5 ? -1 : 1) * U(15, 45);
    const k0 = trueKneeExt(r, h, c);
    if (!Number.isFinite(k0)) continue;
    const pb = personBias();
    let it = 0, wasIn = false, left = false;
    for (; it < 6; it++) {
      const s = session(r, h, c, mode, pb);
      if (!s) break;
      // vecchia regola: si modifica solo quando l'app dice "da fare"; nuova: si segue saddle.move
      const mv = policy === 'vecchia' ? (s.level === 'action' ? s.suggested : 0) : s.move;
      if (!Number.isFinite(mv) || Math.abs(mv) < 3) break;
      h += Math.sign(mv) * Math.min(10, Math.abs(mv));
      const k = trueKneeExt(r, h, c);
      if (k >= 30 && k <= 40) wasIn = true; else if (wasIn) left = true;
    }
    const k = trueKneeExt(r, h, c);
    if (k >= 30 && k <= 40) inEnd++;
    if (k >= 33 && k <= 37) tight++;
    if (Math.abs(k - 35) > Math.abs(k0 - 35) + 1) worse++;
    if (left && !(k >= 30 && k <= 40)) exited++;
    iters.push(it + 1); finalErr.push(Math.abs(k - 35));
    n++;
  }
  loop[mode.key + policy + c] = { inEnd: inEnd / N, tight: tight / N, med: pct(finalErr, 0.5), it: mean(iters) };
  out(`| ${mode.label} | ${policy} | ${c ? 'sì' : 'no'} | **${pc(inEnd / N)}** | ${pc(tight / N)} | ${f1(pct(finalErr, 0.5))}° | ${f1(mean(iters))} | ${pc(worse / N)} | ${pc(exited / N)} |`);
}
out('');
out('"Vecchia" = si modifica la sella solo quando l\'app dice "da fare" (regola fino alla versione 6dd2b9c). "Nuova" = si applica la modifica proposta verso il centro del range anche nella zona incerta se la misura è precisa (adesivi). "Usciti dal range" = entrati nel range e poi usciti per una modifica successiva.');
out('');

// ------------------------------------------------------------------ 3b. scenario reale
out('### Scenario realistico: sella regolata con la formula del cavallo e ritoccata a sensazione');
out('');
out('Partenza: 0,883 × cavallo ± 15 mm di ritocchi personali. Poi l\'utente segue l\'app (regola nuova).');
out('');
out('| Modalità | Nel range alla partenza | Nel range alla fine | Entro 33–37° alla fine | Peggiorati di oltre 1° | Usciti dal range | Sessioni (media) |');
out('|---|---|---|---|---|---|---|');
const real = {};
for (const mode of MODES) {
  let s0 = 0, s1 = 0, t1 = 0, worse = 0, exited = 0, its = [], n = 0;
  while (n < N) {
    const r = makeRiderModel();
    let h = 0.883 * r.inseam + N0(15);
    const k0 = trueKneeExt(r, h, C);
    if (!Number.isFinite(k0)) continue;
    const pb = personBias();
    let it = 0;
    for (; it < 6; it++) {
      const s = session(r, h, C, mode, pb);
      if (!s || !Number.isFinite(s.move) || Math.abs(s.move) < 3) break;
      h += Math.sign(s.move) * Math.min(10, Math.abs(s.move));
    }
    const k = trueKneeExt(r, h, C);
    const in0 = k0 >= 30 && k0 <= 40, in1 = k >= 30 && k <= 40;
    s0 += in0; s1 += in1; t1 += k >= 33 && k <= 37;
    if (Math.abs(k - 35) > Math.abs(k0 - 35) + 1) worse++;
    if (in0 && !in1) exited++;
    its.push(it + 1); n++;
  }
  real[mode.key] = { s0: s0 / N, s1: s1 / N };
  out(`| ${mode.label} | ${pc(s0 / N)} | **${pc(s1 / N)}** | ${pc(t1 / N)} | ${pc(worse / N)} | ${pc(exited / N)} | ${f1(mean(its))} |`);
}
out('');

// ------------------------------------------------------------------ 4. formula statica
out('## 4. Confronto con una formula statica (metro e cavallo)');
out('');
out('Stessi ciclisti virtuali, sella regolata a 0,883 × cavallo (LeMond) o con il 109% (Hamley), senza nessuna ripresa.');
out('');
{
  // gamba completamente tesa (posizione impossibile da tenere) = sella troppo alta: conta come 0°
  const lem = [], ham = [];
  for (let i = 0; i < N; i++) {
    const r = makeRiderModel();
    const kL = trueKneeExt(r, 0.883 * r.inseam, C), kH = trueKneeExt(r, 1.09 * r.inseam - CRANK, C);
    lem.push(Number.isFinite(kL) ? kL : 0); ham.push(Number.isFinite(kH) ? kH : 0);
  }
  const inR = (a) => a.filter((k) => k >= 30 && k <= 40).length / a.length;
  const fin = (a) => a.filter((k) => k > 0);
  out('| Metodo | Ginocchio risultante (media ± DS) | Nel range 30–40° | Sella troppo alta (< 30°) | Troppo bassa (> 40°) |');
  out('|---|---|---|---|---|');
  for (const [name, a] of [['LeMond 0,883 × cavallo', lem], ['Hamley 109%', ham]]) {
    out(`| ${name} | ${f1(mean(fin(a)))}° ± ${f1(sdv(fin(a)))}° | ${pc(inR(a))} | ${pc(a.filter((k) => k < 30).length / a.length)} | ${pc(a.filter((k) => k > 40).length / a.length)} |`);
  }
  out(`| App senza adesivi, ciclo di correzione | | ${pc(loop['markerless' + 'nuova' + C].inEnd)} | | |`);
  out(`| App con adesivi, ciclo di correzione | | ${pc(loop['markers' + 'nuova' + C].inEnd)} | | |`);
}
out('');

// ------------------------------------------------------------------ 5. effetto delle correzioni di fase 1
out('## 5. Quanto contano le correzioni di fase 1');
out('');
out('Con adesivi, stessa ripresa con e senza l\'adesivo sulla pedivella (che permette di correggere lo sbieco), sbieco fino a 20°.');
out('');
{
  const e1 = [], e2 = [];
  let n = 0;
  while (n < N) {
    const r = makeRiderModel();
    const h = heightFor(r, U(25, 45), C);
    const truth = trueKneeExt(r, h, C);
    const err = sessionErrors(true, personBias());
    const yaw = U(0, 20);
    const a = shoot(r, h, C, { markers: true, crankSticker: true, err, yaw });
    const b = a && a.map((f) => ({ ...f, extra: null, mk: { hits: 6, expected: 7 } }));
    if (!a) continue;
    const ra = analyzeSagittal(a, { ...OPTS, side: 'right' }), rb = analyzeSagittal(b, { ...OPTS, side: 'right' });
    e1.push(ra.metrics.kneeExt.mean - truth); e2.push(rb.metrics.kneeExt.mean - truth);
    n++;
  }
  out('| Adesivo sulla pedivella | Errore medio ginocchio | DS | 95% entro |');
  out('|---|---|---|---|');
  out(`| sì (sbieco corretto) | ${f1(mean(e1))}° | ${f1(sdv(e1))}° | ±${f1(pct(e1.map(Math.abs), 0.95))}° |`);
  out(`| no | ${f1(mean(e2))}° | ${f1(sdv(e2))}° | ±${f1(pct(e2.map(Math.abs), 0.95))}° |`);
}
out('');

// ------------------------------------------------------------------ 6. asimmetrie inventate
out('## 6. Falsi allarmi di asimmetria');
out('');
out('Ciclisti perfettamente simmetrici: quante volte l\'app segnala una differenza tra le gambe?');
out('');
out('| Modalità | "Asimmetria" come azione da valutare | Solo informativa | Avviso di incoerenza DX/SX |');
out('|---|---|---|---|');
for (const mode of MODES) {
  let cons = 0, info = 0, incoh = 0, n = 0;
  while (n < N) {
    const r = makeRiderModel();
    const s = session(r, heightFor(r, U(28, 42), C), C, mode, personBias());
    if (!s) continue;
    const a = s.rep.actions.filter((x) => x.area === 'Asimmetria gambe');
    if (a.some((x) => x.level === 'consider')) cons++;
    else if (a.length) info++;
    if (s.rep.consistency && !s.rep.consistency.ok) incoh++;
    n++;
  }
  out(`| ${mode.label} | ${pc(cons / N)} | ${pc(info / N)} | ${pc(incoh / N)} |`);
}
out('');

if (!QUICK) {
  const fs = await import('node:fs');
  fs.writeFileSync(new URL('../docs/STUDIO_AFFIDABILITA_risultati.md', import.meta.url), md.join('\n') + '\n');
}
