// Motore di analisi: dalla sequenza di landmark (pixel) ai parametri della messa in sella.
// Nessuna dipendenza dal DOM.
import {
  LM, sideIndices, angleAt, elevation, fitCircle, fillGaps, savgol, dist, sub, add, mul, dot, norm,
  stats, median, mean, findPeaks, RAD, wrap360, percentile, fitEllipseAxis,
} from './geometry.js';

/** Quota della testa del 1° metatarso (≈ perno pedale) lungo il segmento tallone→punta. */
export const SPINDLE_RATIO = 0.70;
const VIS_MIN = 0.3;

/**
 * frames: [{ t: secondi, lm: [{x,y,v}] (33 landmark in pixel) | null }]
 */
export function detectSide(frames) {
  const keys = ['shoulder', 'hip', 'knee', 'ankle', 'heel', 'foot', 'elbow', 'wrist'];
  const score = { left: 0, right: 0 };
  for (const side of ['left', 'right']) {
    const idx = sideIndices(side);
    let s = 0, n = 0;
    for (const f of frames) {
      if (!f.lm) continue;
      for (const k of keys) { s += f.lm[idx[k]]?.v ?? 0; n++; }
    }
    score[side] = n ? s / n : 0;
  }
  return { side: score.left >= score.right ? 'left' : 'right', score };
}

/**
 * Corregge gli scambi di etichetta tra gamba destra e sinistra (frequenti nelle riprese laterali,
 * quando le gambe si incrociano): per ogni fotogramma sceglie l'assegnazione più coerente con la
 * traiettoria prevista (velocità costante) dei fotogrammi precedenti.
 */
const LEG_PAIRS = [[LM.L_KNEE, LM.R_KNEE], [LM.L_ANKLE, LM.R_ANKLE], [LM.L_HEEL, LM.R_HEEL], [LM.L_FOOT, LM.R_FOOT]];
export function fixLegSwaps(frames) {
  let prev = null, prev2 = null, swaps = 0;
  const out = frames.map((f) => {
    if (!f.lm) { prev2 = prev = null; return f; }
    let lm = f.lm;
    if (prev) {
      const pred = (i) => (prev2 ? { x: 2 * prev[i].x - prev2[i].x, y: 2 * prev[i].y - prev2[i].y } : prev[i]);
      let same = 0, swap = 0;
      for (const [a, b] of LEG_PAIRS) {
        const pa = pred(a), pb = pred(b);
        same += dist(lm[a], pa) + dist(lm[b], pb);
        swap += dist(lm[b], pa) + dist(lm[a], pb);
      }
      if (swap < 0.5 * same) {
        lm = lm.slice();
        for (const [a, b] of LEG_PAIRS) [lm[a], lm[b]] = [lm[b], lm[a]];
        swaps++;
      }
    }
    prev2 = prev; prev = lm;
    return lm === f.lm ? f : { ...f, lm };
  });
  return { frames: out, swaps };
}

/** Frazione media di adesivi trovati per fotogramma (0 se la ripresa è senza adesivi). */
export function markerCoverage(frames) {
  const withMk = frames.filter((f) => f.mk && f.mk.expected);
  if (!withMk.length) return 0;
  return mean(withMk.map((f) => f.mk.hits / f.mk.expected)) * (withMk.length / Math.max(1, frames.filter((f) => f.lm).length));
}

function estimateFps(frames) {
  const dts = [];
  for (let i = 1; i < frames.length; i++) dts.push(frames[i].t - frames[i - 1].t);
  const dt = median(dts);
  return dt > 0 ? 1 / dt : 30;
}

/** Estrae, interpola e filtra le serie dei punti richiesti. Ritorna array di oggetti {key: {x,y}|null}. */
function extractPoints(frames, idxMap, fps) {
  const win = fps >= 75 ? 9 : fps >= 45 ? 7 : 5;
  const maxGap = Math.max(3, Math.round(fps * 0.15));
  const out = frames.map(() => ({}));
  for (const [key, id] of Object.entries(idxMap)) {
    const xs = frames.map((f) => (f.lm && (f.lm[id]?.v ?? 1) >= VIS_MIN ? f.lm[id].x : null));
    const ys = frames.map((f) => (f.lm && (f.lm[id]?.v ?? 1) >= VIS_MIN ? f.lm[id].y : null));
    const sx = savgol(fillGaps(xs, maxGap), win);
    const sy = savgol(fillGaps(ys, maxGap), win);
    for (let i = 0; i < frames.length; i++) out[i][key] = sx[i] != null && sy[i] != null ? { x: sx[i], y: sy[i] } : null;
  }
  return out;
}

/** Interpola e filtra una serie di punti {x,y}|null. */
function smoothPoints(pts, fps) {
  const win = fps >= 75 ? 9 : fps >= 45 ? 7 : 5;
  const maxGap = Math.max(3, Math.round(fps * 0.15));
  const sx = savgol(fillGaps(pts.map((p) => (p ? p.x : null)), maxGap), win);
  const sy = savgol(fillGaps(pts.map((p) => (p ? p.y : null)), maxGap), win);
  return pts.map((_, i) => (sx[i] != null && sy[i] != null ? { x: sx[i], y: sy[i] } : null));
}

/** Valore interpolato di una serie a indice frazionario. */
function at(arr, fi) {
  const i = Math.floor(fi), f = fi - i;
  const a = arr[i], b = arr[i + 1];
  if (a == null) return b ?? null;
  if (b == null || f === 0) return a;
  return a + (b - a) * f;
}

/** Indice frazionario in [s,e) in cui la serie monotona `u` vale `target`. */
function indexAtValue(u, s, e, target) {
  for (let i = s; i < e - 1; i++) {
    if (u[i] == null || u[i + 1] == null) continue;
    if ((u[i] <= target && u[i + 1] >= target)) {
      const d = u[i + 1] - u[i];
      return i + (d > 0 ? (target - u[i]) / d : 0);
    }
  }
  return null;
}

function argExt(arr, s, e, type = 'min') {
  let best = null, bi = -1;
  for (let i = s; i < e; i++) {
    const v = arr[i];
    if (v == null || !Number.isFinite(v)) continue;
    if (best == null || (type === 'min' ? v < best : v > best)) { best = v; bi = i; }
  }
  return bi < 0 ? null : { value: best, index: bi };
}

/** Correzione dell'altezza sella (in px) per portare la flessione del ginocchio a `targetFlex`. */
export function saddleDeltaPx(H, A, T, S, targetFlex, seatTubeDeg, facing) {
  const theta = (180 - targetFlex) / RAD;
  const d = Math.sqrt(T * T + S * S - 2 * T * S * Math.cos(theta));
  const a = seatTubeDeg / RAD;
  const u = { x: -facing * Math.cos(a), y: -Math.sin(a) }; // su e indietro lungo il piantone (y immagine verso il basso)
  const v = sub(H, A);
  const vu = dot(v, u);
  const disc = vu * vu - dot(v, v) + d * d;
  if (disc < 0) return null;
  const r1 = -vu + Math.sqrt(disc), r2 = -vu - Math.sqrt(disc);
  return Math.abs(r1) < Math.abs(r2) ? r1 : r2;
}

// ------------------------------------------------------------------------------------------
// VISTA LATERALE
// ------------------------------------------------------------------------------------------
export function analyzeSagittal(frames, opts = {}) {
  const {
    side: sideOpt = 'auto', crankLengthMm = 172.5, seatTubeDeg = 73,
    mmPerPx: manualScale = null, kneeTarget = [30, 40],
  } = opts;
  const warnings = [];
  const swapFix = fixLegSwaps(frames);
  frames = swapFix.frames;
  const fps = estimateFps(frames);
  const n = frames.length;
  const detected = frames.filter((f) => f.lm).length;
  const detectionRate = n ? detected / n : 0;
  const sideInfo = detectSide(frames);
  const side = sideOpt === 'auto' ? sideInfo.side : sideOpt;
  const idx = sideIndices(side);
  let P = extractPoints(frames, idx, fps);
  for (const p of P) p.spindle = p.heel && p.foot ? add(p.heel, mul(sub(p.foot, p.heel), SPINDLE_RATIO)) : null;
  // adesivo sulla faccia esterna della pedivella, 3–5 cm dal pedale verso il centro (dove pedale e scarpa
  // non lo coprono): è un punto rigido sulla pedivella, quindi descrive un cerchio esatto attorno al movimento centrale.
  // Intorno a ore 6 può passare dietro la scarpa: i buchi NON si riempiono in linea retta (la retta taglia il cerchio
  // e lo fa sembrare schiacciato, cioè uno sbieco che non c'è) ma lungo il cerchio, dopo averlo ricostruito.
  const withLmN = Math.max(1, frames.filter((f) => f.lm).length);
  const crankSeen = frames.filter((f) => f.extra?.crank).length / withLmN;
  const markerCrank = crankSeen > 0.5;
  if (markerCrank) {
    const win = fps >= 75 ? 9 : fps >= 45 ? 7 : 5;
    const xs = savgol(frames.map((f) => f.extra?.crank?.x ?? null), win), ys = savgol(frames.map((f) => f.extra?.crank?.y ?? null), win);
    P.forEach((p, i) => { p.crankMk = xs[i] != null && ys[i] != null ? { x: xs[i], y: ys[i] } : null; });
  } else if (crankSeen > 0.1) {
    warnings.push({ level: 'warn', text: `Adesivo della pedivella visto solo nel ${(crankSeen * 100).toFixed(0)}% dei fotogrammi: non usato (sbieco non corretto). Spostalo 1–2 cm più verso il centro della pedivella, dove la scarpa non lo copre.` });
  }

  // sbieco: il cerchio della pedivella appare come un'ellisse. Con l'adesivo sulla pedivella il rapporto tra
  // gli assi misura l'angolo; senza, la caviglia che ruota deforma la traiettoria del piede di qualche % e si
  // segnalano solo gli sbiechi grandi.
  let Praw = P;
  const yaw = estimateYaw(P.map((p) => (markerCrank ? p.crankMk : p.spindle)), markerCrank);
  if (yaw.correct) P = P.map((p) => stretchPoints(p, yaw));
  const unstretch = (pt) => (!pt || !yaw.correct ? pt : yaw.axis === 'x' ? { x: yaw.cx + (pt.x - yaw.cx) * yaw.q, y: pt.y } : { x: pt.x, y: yaw.cy + (pt.y - yaw.cy) * yaw.q });
  if (yaw.deg != null && yaw.deg > (markerCrank ? 10 : 20)) {
    warnings.push({ level: 'warn', text: `La telecamera era di sbieco di circa ${yaw.deg.toFixed(0)}° rispetto alla bici${yaw.correct ? ' (valori corretti, ma con meno precisione)' : ''}. Rifai la ripresa con il telefono parallelo alla bici.` });
  } else if (yaw.correct && yaw.deg >= 3) {
    warnings.push({ level: 'info', text: `Ripresa leggermente di sbieco (${yaw.deg.toFixed(0)}°): angoli corretti in automatico.` });
  }

  // perno del pedale dall'adesivo della pedivella: sta sulla stessa retta dal movimento centrale, più lontano
  // di L / (L − d), con d = distanza adesivo–perno. Se d non è stata misurata la si stima dai punti del piede:
  // la loro proiezione sulla direzione della pedivella vale R + a·cos φ + b·sin φ (gli scostamenti costanti
  // della suola e di MediaPipe danno solo i termini in φ), e il fit ai minimi quadrati ricava R anche se
  // manca il tratto in cui l'adesivo è coperto.
  let crankMarker = null;
  if (markerCrank) {
    const c0 = fitCircle(P.map((p) => p.crankMk));
    if (c0 && c0.coverage >= 0.6 && c0.relResidual < 0.1) {
      const bb0 = { x: c0.cx, y: c0.cy };
      const filled = fillAlongCircle(P.map((p) => p.crankMk), c0, Math.max(3, Math.round(fps * 0.4)));
      const dIn = opts.crankMarkerMm;
      let ratio, source;
      if (Number.isFinite(dIn) && dIn >= 0 && dIn < 0.6 * crankLengthMm) { ratio = crankLengthMm / (crankLengthMm - dIn); source = 'measured'; }
      else {
        const rows = [];
        P.forEach((p) => {
          if (!p.crankMk || !p.spindle) return;
          const r = dist(p.crankMk, bb0);
          if (!(r > 0)) return;
          const u = mul(sub(p.crankMk, bb0), 1 / r);
          rows.push({ c: u.x, s: u.y, y: dot(sub(p.spindle, bb0), u) });
        });
        const R = harmonicMean(rows);
        ratio = R / c0.r; source = 'estimated';
        const dEst = crankLengthMm * (1 - 1 / ratio);
        if (!(dEst > -15 && dEst < 90)) { ratio = crankLengthMm / (crankLengthMm - 40); source = 'default'; }
        ratio = Math.max(1, ratio);
      }
      const ext = (pt) => (pt ? add(bb0, mul(sub(pt, bb0), ratio)) : null);
      P = P.map((p, i) => ({ ...p, crankMk: filled[i], spindle: ext(filled[i]) }));
      Praw = Praw.map((p, i) => ({ ...p, spindle: unstretch(P[i].spindle) }));
      crankMarker = { ratio, distMm: crankLengthMm * (1 - 1 / ratio), source, seen: crankSeen };
      if (source === 'estimated') warnings.push({ level: 'info', text: `Adesivo della pedivella a circa ${crankMarker.distMm.toFixed(0)} mm dal perno del pedale (stimato). Se misuri questa distanza con il righello e la inserisci nelle impostazioni, le misure in mm diventano più precise.` });
      if (source === 'default') warnings.push({ level: 'warn', text: 'Non riesco a stimare la distanza tra l\'adesivo della pedivella e il perno del pedale: uso 40 mm. Misurala con il righello e inseriscila nelle impostazioni.' });
      if (crankSeen < 0.8) warnings.push({ level: 'info', text: `L'adesivo della pedivella è rimasto coperto nel ${((1 - crankSeen) * 100).toFixed(0)}% dei fotogrammi (di solito dietro la scarpa, intorno a ore 6): il tratto mancante è stato ricostruito lungo il cerchio. Se puoi, spostalo 1–2 cm più verso il centro della pedivella.` });
    }
  }

  // direzione di marcia: le spalle stanno davanti alle anche
  const fx = P.map((p) => (p.shoulder && p.hip ? Math.sign(p.shoulder.x - p.hip.x) : null));
  let facing = mean(fx) >= 0 ? 1 : -1;

  // movimento centrale = centro del cerchio descritto dal perno del pedale
  let circle = fitCircle(P.map((p) => p.spindle));
  let circleSource = 'spindle';
  const circleOk = (c) => c && c.relResidual < 0.25 && c.coverage >= 0.75;
  if (!circleOk(circle)) {
    const c2 = fitCircle(P.map((p) => p.ankle));
    if (circleOk(c2)) { circle = c2; circleSource = 'ankle'; warnings.push({ level: 'warn', text: 'Il tracking del piede è debole: il movimento centrale è stato stimato dalla traiettoria della caviglia. Le misure in mm sono meno affidabili.' }); }
    else if (!circle || !circleOk(circle)) { circle = null; }
  }

  let mmPerPx = null, scaleSource = 'none';
  if (manualScale) { mmPerPx = manualScale; scaleSource = 'manual'; }
  else if (circle && circleSource === 'spindle') { mmPerPx = crankLengthMm / circle.r; scaleSource = 'crank'; }
  else if (circle && circleSource === 'ankle') { mmPerPx = crankLengthMm / circle.r; scaleSource = 'crank-ankle'; }

  // angolo della pedivella (0 = ore 12, 90 = ore 3 in avanti, 180 = ore 6)
  const crankAt = (p, fac) => (circle && p.spindle ? wrap360(Math.atan2(fac * ((circleSource === 'spindle' ? p.spindle : p.ankle).x - circle.cx), -(((circleSource === 'spindle' ? p.spindle : p.ankle).y) - circle.cy)) * RAD) : null);
  let crank = P.map((p) => crankAt(p, facing));
  let unwrapped = unwrap(crank);
  if (circle) {
    const valid = unwrapped.filter((v) => v != null);
    if (valid.length > 2 && valid[valid.length - 1] - valid[0] < 0) {
      // la pedalata procede sempre ore 12 → 3 → 6: se risulta al contrario la direzione stimata era sbagliata
      facing = -facing;
      crank = P.map((p) => crankAt(p, facing));
      unwrapped = unwrap(crank);
    }
  }

  // serie angolari
  const S = {
    t: frames.map((f) => f.t),
    crank,
    kneeFlex: P.map((p) => (p.hip && p.knee && p.ankle ? 180 - angleAt(p.hip, p.knee, p.ankle) : null)),
    hip: P.map((p) => (p.shoulder && p.hip && p.knee ? angleAt(p.shoulder, p.hip, p.knee) : null)),
    ankle: P.map((p) => (p.knee && p.ankle && p.foot ? angleAt(p.knee, p.ankle, p.foot) : null)),
    torso: P.map((p) => (p.hip && p.shoulder ? elevation(p.hip, p.shoulder) : null)),
    shoulder: P.map((p) => (p.hip && p.shoulder && p.elbow ? angleAt(p.hip, p.shoulder, p.elbow) : null)),
    elbowFlex: P.map((p) => (p.shoulder && p.elbow && p.wrist ? 180 - angleAt(p.shoulder, p.elbow, p.wrist) : null)),
    toeDown: P.map((p) => (p.heel && p.foot ? Math.atan2(p.foot.y - p.heel.y, facing * (p.foot.x - p.heel.x)) * RAD : null)),
    kops: P.map((p) => (p.knee && p.spindle ? facing * (p.knee.x - p.spindle.x) : null)), // px, + = ginocchio davanti al perno
    hipY: P.map((p) => (p.hip ? p.hip.y : null)),
    hipX: P.map((p) => (p.hip ? facing * p.hip.x : null)),
  };

  // ---- segmentazione dei cicli
  let bounds = [];
  let crankBased = false;
  if (circle) {
    const valid = unwrapped.filter((v) => v != null);
    if (valid.length) {
      const k0 = Math.ceil(valid[0] / 360), k1 = Math.floor(valid[valid.length - 1] / 360);
      for (let k = k0; k <= k1; k++) {
        const fi = indexAtValue(unwrapped, 0, n, k * 360);
        if (fi != null) bounds.push({ fi, k });
      }
      crankBased = bounds.length >= 2;
    }
  }
  if (!crankBased) {
    // fallback: un ciclo tra due massime estensioni consecutive
    const minDist = Math.max(4, Math.round(fps * 0.4));
    const pk = findPeaks(S.kneeFlex, { minDistance: minDist, prominence: 15, type: 'min' });
    bounds = pk.map((i, k) => ({ fi: i, k }));
    if (!circle) warnings.push({ level: 'warn', text: 'Impossibile ricostruire il cerchio della pedivella: valori a ore 3/ore 6 e misure in mm non disponibili. Verifica che il piede sia sempre visibile e la telecamera perpendicolare.' });
  }

  let cycles = [];
  for (let c = 0; c < bounds.length - 1; c++) {
    const s = Math.ceil(bounds[c].fi), e = Math.floor(bounds[c + 1].fi) + 1;
    if (e - s < 6) continue;
    const t0 = at(S.t, bounds[c].fi), t1 = at(S.t, bounds[c + 1].fi);
    const cyc = { start: s, end: e, t0, t1, dur: t1 - t0 };
    cyc.cadence = 60 / cyc.dur;
    // picco con parabola ai minimi quadrati sui fotogrammi vicini (±35° di pedivella): riduce l'effetto
    // del rumore (il minimo grezzo di una serie rumorosa è sempre troppo basso) e del campionamento
    const hw = Math.max(2, Math.round(((e - s) * 35) / 360));
    const ext = refinePeak(S.kneeFlex, argExt(S.kneeFlex, s, e, 'min'), hw);
    const kmax = refinePeak(S.kneeFlex, argExt(S.kneeFlex, s, e, 'max'), hw);
    const hmin = argExt(S.hip, s, e, 'min');
    const amin = argExt(S.ankle, s, e, 'min');
    const amax = argExt(S.ankle, s, e, 'max');
    const hy = argExt(S.hipY, s, e, 'min'), hy2 = argExt(S.hipY, s, e, 'max');
    const hx = argExt(S.hipX, s, e, 'min'), hx2 = argExt(S.hipX, s, e, 'max');
    cyc.kneeExt = ext?.value ?? null; cyc.kneeExtFrame = ext?.index ?? null;
    cyc.kneeExtCrank = ext && S.crank[ext.index] != null ? S.crank[ext.index] : null;
    cyc.kneeMax = kmax?.value ?? null; cyc.kneeMaxFrame = kmax?.index ?? null;
    cyc.hipMin = hmin?.value ?? null; cyc.hipMinFrame = hmin?.index ?? null;
    cyc.ankleMin = amin?.value ?? null; cyc.ankleMax = amax?.value ?? null;
    cyc.ankleROM = amin && amax ? amax.value - amin.value : null;
    cyc.hipVertPx = hy && hy2 ? hy2.value - hy.value : null;
    cyc.hipHorizPx = hx && hx2 ? hx2.value - hx.value : null;
    cyc.torso = mean(S.torso.slice(s, e));
    cyc.shoulder = mean(S.shoulder.slice(s, e));
    cyc.elbowFlex = mean(S.elbowFlex.slice(s, e));
    if (crankBased) {
      const base = bounds[c].k * 360;
      const iBDC = indexAtValue(unwrapped, s - 1 < 0 ? 0 : s - 1, e + 1, base + 180);
      const i3 = indexAtValue(unwrapped, s - 1 < 0 ? 0 : s - 1, e + 1, base + 90);
      cyc.bdcFrame = iBDC; cyc.threeFrame = i3; cyc.tdcFrame = bounds[c].fi;
      cyc.kneeBDC = iBDC != null ? at(S.kneeFlex, iBDC) : null;
      cyc.toeDownBDC = iBDC != null ? at(S.toeDown, iBDC) : null;
      cyc.ankleBDC = iBDC != null ? at(S.ankle, iBDC) : null;
      cyc.kopsPx = i3 != null ? at(S.kops, i3) : null;
    } else {
      cyc.tdcFrame = null; cyc.bdcFrame = ext?.index ?? null;
      cyc.toeDownBDC = ext ? S.toeDown[ext.index] : null;
    }
    cycles.push(cyc);
  }

  // scarta cicli anomali (pause, errori di tracking)
  const medDur = median(cycles.map((c) => c.dur));
  const rejected = cycles.filter((c) => !(c.dur > 0.7 * medDur && c.dur < 1.4 * medDur)).length;
  cycles = cycles.filter((c) => c.dur > 0.7 * medDur && c.dur < 1.4 * medDur);

  // ---- metriche aggregate
  const k = mmPerPx || null;
  const M = {
    kneeExt: stats(cycles.map((c) => c.kneeExt)),
    kneeBDC: stats(cycles.map((c) => c.kneeBDC)),
    kneeMax: stats(cycles.map((c) => c.kneeMax)),
    hipMin: stats(cycles.map((c) => c.hipMin)),
    torso: stats(cycles.map((c) => c.torso)),
    shoulder: stats(cycles.map((c) => c.shoulder)),
    elbowFlex: stats(cycles.map((c) => c.elbowFlex)),
    ankleROM: stats(cycles.map((c) => c.ankleROM)),
    ankleBDC: stats(cycles.map((c) => c.ankleBDC)),
    toeDownBDC: stats(cycles.map((c) => c.toeDownBDC)),
    kneeExtCrank: stats(cycles.map((c) => c.kneeExtCrank)),
    cadence: stats(cycles.map((c) => c.cadence)),
    kops: stats(cycles.map((c) => (c.kopsPx != null && k ? c.kopsPx * k : null))),
    hipVert: stats(cycles.map((c) => (c.hipVertPx != null && k ? c.hipVertPx * k : null))),
    hipHoriz: stats(cycles.map((c) => (c.hipHorizPx != null && k ? c.hipHorizPx * k : null))),
  };

  // ---- curve medie sul ciclo
  const curves = {};
  for (const key of ['kneeFlex', 'hip', 'ankle', 'toeDown']) curves[key] = cycleCurve(S[key], cycles, crankBased ? unwrapped : null, bounds);

  // ---- antropometria e correzione sella
  const thighPx = median(P.map((p) => (p.hip && p.knee ? dist(p.hip, p.knee) : null)));
  const shankPx = median(P.map((p) => (p.knee && p.ankle ? dist(p.knee, p.ankle) : null)));
  const thighVals = P.map((p) => (p.hip && p.knee ? dist(p.hip, p.knee) : null)).filter((v) => v != null);
  const thighCV = thighVals.length ? stats(thighVals).sd / mean(thighVals) : NaN;
  const targetMid = (kneeTarget[0] + kneeTarget[1]) / 2;
  const deltas = { lo: [], mid: [], hi: [], mid1: [] };
  for (const c of cycles) {
    const p = P[c.kneeExtFrame];
    if (!p?.hip || !p?.ankle || !p?.knee) continue;
    // lunghezze dello stesso fotogramma: coerenti con l'angolo misurato (la stima 2D varia tra i fotogrammi)
    const T = dist(p.hip, p.knee), Sk = dist(p.knee, p.ankle);
    // obiettivo più flesso = sella più bassa; kneeTarget[1] (flessione maggiore) → abbassamento maggiore
    deltas.lo.push(saddleDeltaPx(p.hip, p.ankle, T, Sk, kneeTarget[1], seatTubeDeg, facing));
    deltas.mid.push(saddleDeltaPx(p.hip, p.ankle, T, Sk, targetMid, seatTubeDeg, facing));
    deltas.hi.push(saddleDeltaPx(p.hip, p.ankle, T, Sk, kneeTarget[0], seatTubeDeg, facing));
    deltas.mid1.push(saddleDeltaPx(p.hip, p.ankle, T, Sk, targetMid + 1, seatTubeDeg, facing));
  }
  const saddle = k ? {
    targetFlex: targetMid,
    deltaMm: median(deltas.mid) * k,
    rangeMm: [median(deltas.lo) * k, median(deltas.hi) * k],
    mmPerDeg: Math.abs(median(deltas.mid) - median(deltas.mid1)) * k, // sensibilità: mm di sella per 1° di ginocchio
    seatTubeDeg,
  } : null;

  const bb = circle ? { x: circle.cx, y: circle.cy } : null;
  const body = {
    thighMm: k ? thighPx * k : null,
    shankMm: k ? shankPx * k : null,
    hipBehindBBmm: k && bb ? median(P.map((p) => (p.hip ? facing * (bb.x - p.hip.x) : null))) * k : null,
    hipAboveBBmm: k && bb ? median(P.map((p) => (p.hip ? bb.y - p.hip.y : null))) * k : null,
    wristAheadHipMm: k ? median(P.map((p) => (p.hip && p.wrist ? facing * (p.wrist.x - p.hip.x) : null))) * k : null,
    wristBelowShoulderMm: k ? median(P.map((p) => (p.shoulder && p.wrist ? p.wrist.y - p.shoulder.y : null))) * k : null,
    shoulderToWristMm: k ? median(P.map((p) => (p.shoulder && p.wrist ? dist(p.shoulder, p.wrist) : null))) * k : null,
  };

  // ---- mosso: allungamento degli adesivi di pedivella e caviglia (solo con adesivi)
  const blurPx = median(frames.map((f) => f.mk?.blur?.crank ?? f.mk?.blur?.ankle ?? null));
  const blurMm = k && Number.isFinite(blurPx) ? blurPx * k : null;
  const blurBad = blurMm != null && blurMm > 30;
  if (blurMm != null && blurMm > 15) warnings.push({ level: blurBad ? 'warn' : 'info', text: `Il piede risulta mosso di circa ${blurMm.toFixed(0)} mm per fotogramma: ${blurBad ? 'gli adesivi del piede possono sfuggire. ' : ''}Aggiungi luce (il telefono accorcia l'esposizione) per immagini più nitide.` });

  // ---- controlli di qualità
  if (detectionRate < 0.85) warnings.push({ level: 'warn', text: `Ciclista rilevato solo nel ${(detectionRate * 100).toFixed(0)}% dei fotogrammi. Migliora luce e contrasto e inquadra tutto il corpo.` });
  if (fps < 24) warnings.push({ level: 'warn', text: `Frequenza di campionamento bassa (${fps.toFixed(0)} fps): i picchi di estensione possono essere sottostimati. Usa 60 fps se possibile.` });
  if (circle && circle.relResidual > 0.12) warnings.push({ level: 'warn', text: 'La traiettoria del pedale non è circolare: telecamera probabilmente non perpendicolare alla bici o tracking del piede instabile.' });
  if (Number.isFinite(thighCV) && thighCV > 0.08) warnings.push({ level: 'warn', text: `La lunghezza apparente della coscia varia del ${(thighCV * 100).toFixed(0)}%: possibile ripresa in prospettiva o lato opposto parzialmente sovrapposto.` });
  if (body.thighMm && (body.thighMm < 300 || body.thighMm > 560)) warnings.push({ level: 'warn', text: `Coscia stimata ${body.thighMm.toFixed(0)} mm: valore poco plausibile. Controlla la lunghezza della pedivella o usa la calibrazione manuale.` });
  if (cycles.length < 5) warnings.push({ level: 'warn', text: `Solo ${cycles.length} cicli validi: registra almeno 20–30 secondi di pedalata continua.` });
  if (swapFix.swaps) warnings.push({ level: 'info', text: `Corretti ${swapFix.swaps} scambi di etichetta tra gamba destra e sinistra.` });
  if (rejected) warnings.push({ level: 'info', text: rejected === 1 ? '1 ciclo scartato perché anomalo (durata fuori norma).' : `${rejected} cicli scartati perché anomali (durata fuori norma).` });
  if (sideOpt === 'auto' && Math.abs(sideInfo.score.left - sideInfo.score.right) < 0.03) warnings.push({ level: 'info', text: 'Lato verso la telecamera incerto: verifica che sia corretto o selezionalo manualmente.' });

  // frame "rappresentativi" per la revisione
  const pickFrame = (key) => {
    const vals = cycles.map((c) => c[key]).filter((v) => v != null);
    if (!vals.length) return null;
    return Math.round(vals[Math.floor(vals.length / 2)]);
  };

  return {
    view: 'side', side, facing, fps, nFrames: n, detectionRate, markerCrank, crankMarker, markerCoverage: markerCoverage(frames),
    circle, circleSource, bb, mmPerPx, scaleSource, crankLengthMm, seatTubeDeg, crankBased,
    points: Praw, pointsCorrected: yaw.correct ? P : null, yaw, series: S, cycles, metrics: M, curves, saddle, body,
    events: {
      maxExt: pickFrame('kneeExtFrame'), bdc: pickFrame('bdcFrame'), three: pickFrame('threeFrame'),
      tdc: pickFrame('tdcFrame'), hipMin: pickFrame('hipMinFrame'),
    },
    quality: { warnings, detectionRate, circleRel: circle?.relResidual ?? null, coverage: circle?.coverage ?? null, thighCV, cyclesUsed: cycles.length, sideScore: sideInfo.score, yawDeg: yaw.deg, yawBad: yaw.deg != null && yaw.deg > (markerCrank ? 10 : 20), blurMm, blurBad },
  };
}

/** Stima dello sbieco dal percorso del perno del pedale. */
function estimateYaw(spindlePts, rigid) {
  const e = fitEllipseAxis(spindlePts);
  // l'adesivo rigido è preciso: basta vedere 7 settori su 12 (manca il tratto coperto dalla scarpa)
  if (!e || e.coverage < (rigid ? 0.58 : 0.75) || e.relResidual > 0.12) return { deg: null, correct: false, ellipse: e };
  // asse compresso: orizzontale = telecamera ruotata attorno alla verticale (il caso tipico)
  const q = Math.min(e.rx, e.ry) / Math.max(e.rx, e.ry);
  const axis = e.rx < e.ry ? 'x' : 'y';
  const deg = Math.acos(Math.min(1, q)) * RAD;
  // correzione solo se il punto è rigido sulla pedivella (adesivo) e lo sbieco supera il rumore di stima
  const correct = rigid && deg >= 3 && deg <= 30;
  return { deg, q, axis, cx: e.cx, cy: e.cy, correct, ratio: e.ratio, ellipse: e };
}

/** Riempie i buchi (fino a maxGap fotogrammi) lungo il cerchio c, interpolando l'angolo e non la posizione. */
function fillAlongCircle(pts, c, maxGap) {
  const ang = pts.map((p) => (p ? Math.atan2(p.y - c.cy, p.x - c.cx) : null));
  const un = [];
  let prev = null, off = 0;
  for (const a of ang) {
    if (a == null) { un.push(null); continue; }
    if (prev != null) { const d = a - prev; if (d > Math.PI) off -= 2 * Math.PI; else if (d < -Math.PI) off += 2 * Math.PI; }
    un.push(a + off); prev = a;
  }
  const out = pts.slice();
  let i = 0;
  while (i < un.length) {
    if (un[i] != null) { i++; continue; }
    let j = i;
    while (j < un.length && un[j] == null) j++;
    if (i > 0 && j < un.length && j - i <= maxGap) {
      for (let k = i; k < j; k++) {
        const a = un[i - 1] + ((un[j] - un[i - 1]) * (k - i + 1)) / (j - i + 1);
        out[k] = { x: c.cx + c.r * Math.cos(a), y: c.cy + c.r * Math.sin(a) };
      }
    }
    i = j;
  }
  return out;
}

/** Termine costante R del fit y = R + a·c + b·s ai minimi quadrati (rows: {c, s, y}). */
function harmonicMean(rows) {
  if (rows.length < 10) return mean(rows.map((r) => r.y));
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], v = [0, 0, 0];
  for (const r of rows) {
    const x = [1, r.c, r.s];
    for (let i = 0; i < 3; i++) { v[i] += x[i] * r.y; for (let j = 0; j < 3; j++) A[i][j] += x[i] * x[j]; }
  }
  const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const D = det(A);
  if (Math.abs(D) < 1e-9) return mean(rows.map((r) => r.y));
  return det(A.map((row, i) => [v[i], row[1], row[2]])) / D;
}

/** Riporta i punti nel piano della bici allungando l'asse compresso attorno al centro dell'ellisse. */
function stretchPoints(p, yaw) {
  const out = {};
  for (const [k, v] of Object.entries(p)) {
    out[k] = v && typeof v.x === 'number'
      ? (yaw.axis === 'x' ? { x: yaw.cx + (v.x - yaw.cx) / yaw.q, y: v.y } : { x: v.x, y: yaw.cy + (v.y - yaw.cy) / yaw.q })
      : v;
  }
  return out;
}

/** Affina un estremo con una parabola ai minimi quadrati sui campioni a ±hw. */
function refinePeak(arr, ext, hw) {
  if (!ext) return ext;
  const xs = [], ys = [];
  for (let k = -hw; k <= hw; k++) {
    const v = arr[ext.index + k];
    if (v != null && Number.isFinite(v)) { xs.push(k); ys.push(v); }
  }
  if (xs.length < 5) return ext;
  // fit y = a + b x + c x²
  let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, t0 = 0, t1 = 0, t2 = 0;
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i], y = ys[i];
    s0++; s1 += x; s2 += x * x; s3 += x ** 3; s4 += x ** 4; t0 += y; t1 += x * y; t2 += x * x * y;
  }
  const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const M = [[s0, s1, s2], [s1, s2, s3], [s2, s3, s4]];
  const D = det(M);
  if (Math.abs(D) < 1e-9) return ext;
  const col = (j, v) => M.map((r, i) => r.map((c, k) => (k === j ? v[i] : c)));
  const a = det(col(0, [t0, t1, t2])) / D, b = det(col(1, [t0, t1, t2])) / D, c = det(col(2, [t0, t1, t2])) / D;
  if (Math.abs(c) < 1e-9) return ext;
  const xv = -b / (2 * c);
  if (Math.abs(xv) > hw * 0.6) return ext; // vertice fuori finestra: curva non parabolica, tengo il grezzo
  return { value: a + b * xv + c * xv * xv, index: ext.index, raw: ext.value };
}

function unwrap(angles) {
  const out = new Array(angles.length).fill(null);
  let prev = null, offset = 0;
  for (let i = 0; i < angles.length; i++) {
    const a = angles[i];
    if (a == null) continue;
    if (prev != null) {
      let d = a - prev;
      if (d > 180) offset -= 360; else if (d < -180) offset += 360;
    }
    out[i] = a + offset;
    prev = a;
  }
  return out;
}

/** Curva media ± DS su 36 settori (10°) di pedivella, o sul ciclo normalizzato. */
function cycleCurve(series, cycles, unwrapped, bounds) {
  const NB = 36;
  const per = [];
  for (const c of cycles) {
    const row = [];
    for (let b = 0; b < NB; b++) {
      let fi;
      if (unwrapped) {
        const base = Math.round(unwrapped[c.start] / 360 - 0.5) * 360;
        fi = indexAtValue(unwrapped, Math.max(0, c.start - 1), c.end + 1, base + b * 10 + 5);
      } else {
        fi = c.start + ((c.end - 1 - c.start) * (b + 0.5)) / NB;
      }
      row.push(fi == null ? null : at(series, fi));
    }
    per.push(row);
  }
  const m = [], s = [];
  for (let b = 0; b < NB; b++) {
    const col = per.map((r) => r[b]);
    const st = stats(col);
    m.push(Number.isFinite(st.mean) ? st.mean : null);
    s.push(st.sd || 0);
  }
  return { x: Array.from({ length: NB }, (_, b) => b * 10 + 5), mean: m, sd: s, unit: unwrapped ? 'crank' : 'percent' };
}

// ------------------------------------------------------------------------------------------
// VISTA FRONTALE (davanti o dietro)
// ------------------------------------------------------------------------------------------
export function analyzeFrontal(frames, opts = {}) {
  const { mmPerPx: manualScale = null } = opts;
  const warnings = [];
  const fps = estimateFps(frames);
  const n = frames.length;
  const detectionRate = n ? frames.filter((f) => f.lm).length / n : 0;
  const P = extractPoints(frames, {
    lShoulder: LM.L_SHOULDER, rShoulder: LM.R_SHOULDER, lHip: LM.L_HIP, rHip: LM.R_HIP,
    lKnee: LM.L_KNEE, rKnee: LM.R_KNEE, lAnkle: LM.L_ANKLE, rAnkle: LM.R_ANKLE, lFoot: LM.L_FOOT, rFoot: LM.R_FOOT,
  }, fps);

  const hipW = median(P.map((p) => (p.lHip && p.rHip ? Math.abs(p.lHip.x - p.rHip.x) : null)));
  // scala dalla tibia misurata in vista laterale: nel giro la tibia passa per la verticale e la sua
  // lunghezza apparente massima è quella reale; sta alla profondità delle ginocchia (niente errore prospettico)
  let shankScale = null;
  if (!manualScale && Number.isFinite(opts.shankMm) && opts.shankMm > 250 && opts.shankMm < 600) {
    const pxs = ['l', 'r'].map((L) => percentile(P.map((p) => (p[L + 'Knee'] && p[L + 'Ankle'] ? dist(p[L + 'Knee'], p[L + 'Ankle']) : null)), 0.9));
    if (pxs.every((v) => Number.isFinite(v) && v > 20)) shankScale = opts.shankMm / mean(pxs);
  }
  const k = manualScale || shankScale || null;
  const scaleSource = manualScale ? 'manual' : shankScale ? 'shank' : 'none';
  const unit = k ? 'mm' : '%';
  const toUnit = (px) => (px == null ? null : k ? px * k : (px / hipW) * 100);

  const legs = {};
  for (const L of ['l', 'r']) {
    const hip = P.map((p) => p[L + 'Hip']), knee = P.map((p) => p[L + 'Knee']), ankle = P.map((p) => p[L + 'Ankle']), foot = P.map((p) => p[L + 'Foot']);
    // segno laterale: direzione che si allontana dalla linea mediana del bacino
    const lat = P.map((p) => (p.lHip && p.rHip ? Math.sign(p[L + 'Hip'].x - (p.lHip.x + p.rHip.x) / 2) : null));
    const dev = P.map((p, i) => {
      if (!hip[i] || !knee[i] || !ankle[i] || !lat[i]) return null;
      const tt = (knee[i].y - hip[i].y) / (ankle[i].y - hip[i].y || 1);
      const lineX = hip[i].x + (ankle[i].x - hip[i].x) * tt;
      return (knee[i].x - lineX) * lat[i]; // + laterale (varo), − mediale (valgo)
    });
    const kneeRel = P.map((p, i) => (knee[i] && p.lHip && p.rHip ? (knee[i].x - (p.lHip.x + p.rHip.x) / 2) * (lat[i] || 1) : null));
    const footRel = P.map((p, i) => (foot[i] && p.lHip && p.rHip ? (foot[i].x - (p.lHip.x + p.rHip.x) / 2) * (lat[i] || 1) : null));
    const ky = knee.map((q) => (q ? q.y : null));
    const minDist = Math.max(4, Math.round(fps * 0.4));
    const tops = findPeaks(ky, { minDistance: minDist, prominence: hipW * 0.1, type: 'min' });
    const cyc = [];
    for (let c = 0; c < tops.length - 1; c++) {
      const s = tops[c], e = tops[c + 1];
      const xs = kneeRel.slice(s, e).filter((v) => v != null);
      const ds = dev.slice(s, e).filter((v) => v != null);
      if (xs.length < 4) continue;
      // fase di spinta: prima metà del ciclo (dal PMS al PMI)
      const half = dev.slice(s, s + Math.round((e - s) / 2)).filter((v) => v != null);
      cyc.push({
        start: s, end: e, dur: frames[e].t - frames[s].t,
        travelPx: Math.max(...xs) - Math.min(...xs),
        devMeanPx: mean(ds), devPushPx: mean(half),
        devMaxMedialPx: Math.min(...ds), devMaxLateralPx: Math.max(...ds),
      });
    }
    const medDur = median(cyc.map((c) => c.dur));
    const good = cyc.filter((c) => c.dur > 0.7 * medDur && c.dur < 1.4 * medDur);
    legs[L] = {
      cycles: good,
      travel: stats(good.map((c) => toUnit(c.travelPx))),
      devPush: stats(good.map((c) => toUnit(c.devPushPx))),
      devMedial: stats(good.map((c) => toUnit(c.devMaxMedialPx))),
      devLateral: stats(good.map((c) => toUnit(c.devMaxLateralPx))),
      footVsKnee: toUnit(median(footRel) - median(kneeRel)), // + piede più esterno del ginocchio
      path: P.map((p, i) => (knee[i] && p.lHip && p.rHip ? { x: toUnit(kneeRel[i]), y: toUnit(knee[i].y - (p.lHip.y + p.rHip.y) / 2) } : null)),
      cadence: stats(good.map((c) => 60 / c.dur)),
    };
  }

  // inclinazione del bacino e delle spalle
  const tilt = (a, b) => P.map((p) => (p[a] && p[b] ? Math.atan2(p[a].y - p[b].y, Math.abs(p[a].x - p[b].x)) * RAD : null));
  const pelvis = tilt('lHip', 'rHip');
  const shoulders = tilt('lShoulder', 'rShoulder');
  const range = (arr) => percentile(arr, 0.95) - percentile(arr, 0.05);
  const pelvisRange = range(pelvis);
  const shoulderRange = range(shoulders);
  const pelvisMean = mean(pelvis);
  const lateralShiftPx = range(P.map((p) => (p.lHip && p.rHip ? (p.lHip.x + p.rHip.x) / 2 : null)));

  if (detectionRate < 0.85) warnings.push({ level: 'warn', text: `Ciclista rilevato solo nel ${(detectionRate * 100).toFixed(0)}% dei fotogrammi.` });
  if (legs.l.cycles.length < 5 || legs.r.cycles.length < 5) warnings.push({ level: 'warn', text: 'Pochi cicli validi in vista frontale: registra almeno 20–30 s centrati sulla bici.' });
  if (!k) warnings.push({ level: 'info', text: 'Senza una ripresa laterale le distanze sono espresse in % della larghezza del bacino (distanza tra i centri delle anche).' });
  if (shankScale) warnings.push({ level: 'info', text: `Distanze in mm: scala ricavata dalla tibia misurata nelle riprese laterali (${opts.shankMm.toFixed(0)} mm).` });

  const asym = (a, b) => (Number.isFinite(a) && Number.isFinite(b) && Math.max(a, b) > 0 ? (Math.abs(a - b) / Math.max(a, b)) * 100 : null);
  return {
    view: 'front', fps, nFrames: n, detectionRate, unit, mmPerPx: k, scaleSource, hipWidthPx: hipW, markerCoverage: markerCoverage(frames),
    points: P, legs,
    pelvis: { series: pelvis, range: pelvisRange, mean: pelvisMean },
    shoulders: { series: shoulders, range: shoulderRange },
    lateralShift: toUnit(lateralShiftPx),
    asymmetry: { travel: asym(legs.l.travel.mean, legs.r.travel.mean) },
    quality: { warnings, detectionRate },
  };
}
