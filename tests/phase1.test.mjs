// Test delle correzioni di fase 1: sbieco, picco, mosso, adesivi seguiti nel tempo, coerenza DX/SX,
// scala frontale dalla tibia, confronto tra sessioni.
// Esecuzione: node tests/phase1.test.mjs
import { analyzeSagittal, analyzeFrontal } from '../js/analysis.js';
import { combineReport } from '../js/report.js';
import { reliabilityOf } from '../js/reliability.js';
import { fitEllipseAxis } from '../js/geometry.js';
import { refineWithMarkers, createMarkerTracker, makeTarget, markerPlan, findMarker, MARKER_PRESETS } from '../js/markers.js';
import { evaluateFraming } from '../js/guide.js';
import { compareSessions } from '../mobile/sessions.js';
import { makeRider } from './synthetic-rider.mjs';

let failures = 0;
const check = (name, cond, info = '') => { console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${info ? '  — ' + info : ''}`); if (!cond) failures++; };
const opts = { crankLengthMm: 172.5, seatTubeDeg: 73, kneeTarget: [30, 40] };
const sp = (lm) => ({ x: lm[30].x + (lm[32].x - lm[30].x) * 0.7, y: lm[30].y + (lm[32].y - lm[30].y) * 0.7 });
// adesivo sulla pedivella a d mm dal perno, verso il movimento centrale (BB del ciclista sintetico in 1000,800)
const BBs = { x: 1000, y: 800 };
const crankPt = (lm, d = 40) => { const q = sp(lm), k = 1 - d / 172.5; return { x: BBs.x + (q.x - BBs.x) * k, y: BBs.y + (q.y - BBs.y) * k }; };
const withCrank = (fr, d = 40) => fr.map((f) => ({ ...f, extra: { crank: crankPt(f.lm, d) }, mk: { hits: 7, expected: 7 } }));
const squeeze = (fr, deg) => { const c = Math.cos(deg * Math.PI / 180); return fr.map((f) => ({ ...f, lm: f.lm.map((p) => ({ ...p, x: 1000 + (p.x - 1000) * c })), ...(f.extra?.crank ? { extra: { crank: { x: 1000 + (f.extra.crank.x - 1000) * c, y: f.extra.crank.y } } } : {}) })); };

// --- ellisse
{
  const pts = Array.from({ length: 90 }, (_, i) => ({ x: 300 + 80 * Math.cos(i / 14), y: 200 + 100 * Math.sin(i / 14) }));
  const e = fitEllipseAxis(pts);
  check('ellisse: centro e semiassi', Math.abs(e.cx - 300) < 1e-6 && Math.abs(e.rx - 80) < 1e-6 && Math.abs(e.ry - 100) < 1e-6, `${e.rx.toFixed(3)} × ${e.ry.toFixed(3)}`);
}

// --- sbieco con adesivo sulla pedivella: stimato e corretto
const base = makeRider({ seconds: 12 });
const truth = Math.min(...base.truth);
const ref = analyzeSagittal(withCrank(base.frames), opts);
for (const yaw of [8, 15]) {
  const r = analyzeSagittal(withCrank(squeeze(base.frames, yaw)), opts);
  check(`sbieco ${yaw}°: stimato`, Math.abs(r.yaw.deg - yaw) < 0.5, r.yaw.deg.toFixed(2));
  check(`sbieco ${yaw}°: ginocchio corretto (±0.3°)`, Math.abs(r.metrics.kneeExt.mean - truth) < 0.3, `${r.metrics.kneeExt.mean.toFixed(2)} vs ${truth.toFixed(2)}`);
  check(`sbieco ${yaw}°: sella corretta (±1 mm)`, Math.abs(r.saddle.deltaMm - ref.saddle.deltaMm) < 1, `${r.saddle.deltaMm.toFixed(1)} vs ${ref.saddle.deltaMm.toFixed(1)}`);
  check(`sbieco ${yaw}°: punti per il disegno restano quelli dell'immagine`, r.points !== r.pointsCorrected && r.pointsCorrected != null);
  check(`sbieco ${yaw}°: ${yaw > 10 ? 'ripresa da rifare' : 'nessun allarme'}`, r.quality.yawBad === (yaw > 10));
}
{
  const r = analyzeSagittal(withCrank(squeeze(base.frames, 15)), opts);
  const rel = reliabilityOf(r);
  check('sbieco oltre 10°: margini di un livello più larghi, modalità invariata', rel.key === 'markers' && rel.err.knee === 5 && /sbieco/.test(rel.label), rel.label);
  const r0 = analyzeSagittal(squeeze(base.frames, 10), opts);
  check('senza adesivo pedivella: nessuna correzione automatica', !r0.yaw.correct);
}

// --- adesivo della pedivella lontano dal perno: distanza stimata o misurata
{
  const rEst = analyzeSagittal(withCrank(base.frames, 45), opts);
  check('pedivella: distanza adesivo–perno stimata (±3 mm)', rEst.crankMarker?.source === 'estimated' && Math.abs(rEst.crankMarker.distMm - 45) < 3, rEst.crankMarker?.distMm.toFixed(1));
  check('pedivella: scala e sella giuste con distanza stimata', Math.abs(rEst.mmPerPx - 1.725) < 0.03 && Math.abs(rEst.saddle.deltaMm - ref.saddle.deltaMm) < 1.5, `${rEst.mmPerPx.toFixed(3)} mm/px, sella ${rEst.saddle.deltaMm.toFixed(1)}`);
  const rMeas = analyzeSagittal(withCrank(base.frames, 45), { ...opts, crankMarkerMm: 45 });
  check('pedivella: distanza misurata usata', rMeas.crankMarker.source === 'measured' && Math.abs(rMeas.mmPerPx - 1.725) < 0.005, rMeas.mmPerPx.toFixed(4));
  // punti del piede spostati di 2 cm (suola, errori di MediaPipe): la stima della distanza non deve risentirne
  const shifted = withCrank(base.frames, 45).map((f) => ({ ...f, lm: f.lm.map((p, i) => ([30, 32].includes(i) ? { ...p, x: p.x + 8, y: p.y - 11 } : p)) }));
  const rSh = analyzeSagittal(shifted, opts);
  check('pedivella: stima robusta a uno scostamento costante del piede', Math.abs(rSh.crankMarker.distMm - 45) < 3, rSh.crankMarker.distMm.toFixed(1));
}

// --- adesivo della pedivella coperto dalla scarpa intorno a ore 6
{
  const hide = (fr, half) => fr.map((f) => {
    const phi = ((90 / 60) * 360 * f.t) % 360;
    return Math.abs(phi - 180) < half ? { ...f, extra: null, mk: { hits: 6, expected: 7 } } : f;
  });
  for (const half of [30, 60]) {
    const r = analyzeSagittal(hide(withCrank(base.frames, 40), half), opts);
    check(`pedivella coperta ±${half}° a ore 6: nessuno sbieco finto`, !r.yaw.correct && !r.quality.yawBad, `${r.yaw.deg?.toFixed(1)}°`);
    check(`pedivella coperta ±${half}° a ore 6: sella e distanza corrette`, Math.abs(r.saddle.deltaMm - ref.saddle.deltaMm) < 1 && Math.abs(r.crankMarker.distMm - 40) < 2, `${r.saddle.deltaMm.toFixed(1)} mm, ${r.crankMarker.distMm.toFixed(1)} mm`);
  }
  const r12 = analyzeSagittal(hide(withCrank(squeeze(base.frames, 12), 40), 40), opts);
  check('pedivella coperta ±40° e sbieco vero di 12°: sbieco stimato e corretto', Math.abs(r12.yaw.deg - 12) < 1 && Math.abs(r12.metrics.kneeExt.mean - truth) < 0.4, `${r12.yaw.deg.toFixed(1)}°, ginocchio ${r12.metrics.kneeExt.mean.toFixed(2)}`);
}

// --- picco del ginocchio con rumore: l'errore sistematico verso "più esteso" si riduce
{
  let bias = 0;
  for (let k = 0; k < 4; k++) bias += analyzeSagittal(makeRider({ noise: 6, seconds: 12 }).frames, opts).metrics.kneeExt.mean - truth;
  bias /= 4;
  check('rumore 6 px: errore medio del picco < 0.6°', Math.abs(bias) < 0.6, bias.toFixed(2));
}

// --- mosso misurato dagli adesivi
{
  const fr = withCrank(base.frames).map((f) => ({ ...f, mk: { hits: 7, expected: 7, blur: { crank: 20 } } }));
  const r = analyzeSagittal(fr, opts);
  check('mosso: 20 px ≈ 35 mm segnalati', r.quality.blurBad && Math.abs(r.quality.blurMm - 20 * r.mmPerPx) < 0.1, r.quality.blurMm.toFixed(1));
}

// --- adesivi: tracciamento, salto scartato, scambio caviglia/pedivella
{
  const Wd = 200, Hd = 200;
  const img = (spots) => {
    const data = new Uint8ClampedArray(Wd * Hd * 4);
    for (let i = 0; i < Wd * Hd; i++) { data[i * 4] = 40; data[i * 4 + 1] = 40; data[i * 4 + 2] = 40; data[i * 4 + 3] = 255; }
    for (const s of spots) for (let y = -s.ry; y <= s.ry; y++) for (let x = -s.rx; x <= s.rx; x++) {
      if ((x / s.rx) ** 2 + (y / s.ry) ** 2 > 1) continue;
      const k = ((Math.round(s.y) + y) * Wd + Math.round(s.x) + x) * 4;
      data[k] = 90; data[k + 1] = 255; data[k + 2] = 60;
    }
    return { width: Wd, height: Hd, data };
  };
  const target = makeTarget({ h: 105 });
  const lm = Array.from({ length: 33 }, () => ({ x: 0, y: 0, v: 0.9 }));
  lm[26] = { x: 100, y: 40, v: 0.9 }; lm[28] = { x: 100, y: 120, v: 0.9 };
  lm[30] = { x: 80, y: 150, v: 0.9 }; lm[32] = { x: 130, y: 150, v: 0.9 };
  const plan = markerPlan('side', 'right').filter((m) => ['knee', 'ankle', 'crank'].includes(m.key));
  // pedivella (più lontana dal ginocchio) in 115,150 e caviglia in 102,122; il punto stimato della caviglia è
  // ambiguo, lo scambio va corretto
  const r = refineWithMarkers(img([{ x: 100, y: 42, rx: 3, ry: 3 }, { x: 102, y: 122, rx: 3, ry: 3 }, { x: 115, y: 150, rx: 3, ry: 3 }]), 1, lm, plan, target);
  check('adesivi: caviglia e pedivella assegnate bene', Math.abs(r.lm[28].y - 122) < 1 && Math.abs(r.extra.crank.x - 115) < 1, JSON.stringify({ a: r.lm[28], s: r.extra.crank }));
  // posa sbagliata: il punto della caviglia cade sull'adesivo della pedivella e viceversa → scambio corretto
  const lmSw = lm.slice(); lmSw[28] = { x: 112, y: 146, v: 0.9 }; lmSw[30] = { x: 90, y: 124, v: 0.9 }; lmSw[32] = { x: 110, y: 124, v: 0.9 };
  const rs = refineWithMarkers(img([{ x: 100, y: 42, rx: 3, ry: 3 }, { x: 102, y: 122, rx: 3, ry: 3 }, { x: 115, y: 150, rx: 3, ry: 3 }]), 1, lmSw, plan, target);
  check('adesivi: scambio caviglia/pedivella corretto', Math.abs(rs.lm[28].y - 122) < 1 && Math.abs(rs.extra.crank.y - 150) < 1, JSON.stringify({ a: rs.lm[28], s: rs.extra.crank }));
  // adesivo mosso: allungato in orizzontale
  const rb = refineWithMarkers(img([{ x: 100, y: 42, rx: 3, ry: 3 }, { x: 102, y: 122, rx: 3, ry: 3 }, { x: 115, y: 150, rx: 9, ry: 3 }]), 1, lm, plan, target);
  check('adesivi: mosso misurato dalla forma', rb.blur.crank > 8 && rb.blur.crankRel > 1.2, `${rb.blur.crank.toFixed(1)} px, rel ${rb.blur.crankRel.toFixed(2)}`);
  // tracciamento: un oggetto dello stesso colore compare lontano dalla traiettoria → scartato
  const tr = createMarkerTracker();
  const kneeOnly = plan.filter((m) => m.key === 'knee');
  const lmFar = lm.slice(); lmFar[26] = { x: 100, y: 40, v: 0.9 };
  for (let i = 0; i < 3; i++) refineWithMarkers(img([{ x: 100 + i * 4, y: 42, rx: 3, ry: 3 }]), 1, lmFar, kneeOnly, target, tr);
  const rj = refineWithMarkers(img([{ x: 93, y: 44, rx: 3, ry: 3 }]), 1, lmFar, kneeOnly, target, tr);
  check('adesivi: salto incoerente scartato', rj.hits === 0 && tr.jumps === 1, `hits ${rj.hits}, salti ${tr.jumps}`);
}

// --- preset verde: verde fluo e verdi da ufficio sì, pelle e altri colori no
{
  const patch = (rgb) => { const data = new Uint8ClampedArray(20 * 20 * 4); for (let i = 0; i < 400; i++) { data.set([...rgb, 255], i * 4); } return { width: 20, height: 20, data }; };
  const t = makeTarget({ h: MARKER_PRESETS.green.h, tol: MARKER_PRESETS.green.tol });
  const yes = [[150, 255, 60], [60, 230, 70], [40, 160, 70]].every((c) => findMarker(patch(c), 10, 10, 8, t));
  const no = [[224, 172, 140], [170, 110, 75], [240, 220, 40], [40, 170, 230]].every((c) => !findMarker(patch(c), 10, 10, 8, t));
  check('preset verde: riconosce verde fluo e verdi brillanti', yes);
  check('preset verde: ignora pelle, giallo e azzurro', no);
}

// --- adesivo visto a metà scartato
{
  const W2 = 120;
  const img2 = (rx, cx) => { const data = new Uint8ClampedArray(W2 * W2 * 4); for (let i = 0; i < W2 * W2; i++) data.set([40, 40, 40, 255], i * 4); for (let y = -5; y <= 5; y++) for (let x = -rx; x <= 5; x++) { if (x * x + y * y > 25) continue; data.set([90, 255, 60, 255], ((60 + y) * W2 + cx + x) * 4); } return { width: W2, height: W2, data }; };
  const tr = createMarkerTracker();
  const lmK = Array.from({ length: 33 }, () => ({ x: 0, y: 0, v: 0.9 })); lmK[26] = { x: 60, y: 60, v: 0.9 };
  const plan1 = markerPlan('side', 'right').filter((m) => m.key === 'knee');
  const t = makeTarget({ h: 105 });
  for (let i = 0; i < 6; i++) refineWithMarkers(img2(5, 60), 1, lmK, plan1, t, tr);
  const rp = refineWithMarkers(img2(-2, 60), 1, lmK, plan1, t, tr); // metà sinistra coperta
  check('adesivo visto a metà: scartato', rp.hits === 0 && tr.partial === 1, `hits ${rp.hits}, scartati ${tr.partial}`);
}

// --- coerenza DX/SX
{
  const R = analyzeSagittal(withCrank(base.frames), opts);
  const L = analyzeSagittal(withCrank(base.frames), opts);
  const ok = combineReport({ side_right: R, side_left: L }, 'road_race', 'high');
  check('DX/SX coerenti: nessun avviso', ok.consistency.ok && !ok.actions.some((a) => a.area === 'Coerenza riprese'));
  const L2 = { ...L, body: { ...L.body, thighMm: L.body.thighMm * 1.12 } };
  const bad = combineReport({ side_right: R, side_left: L2 }, 'road_race', 'high');
  check('DX/SX: gamba diversa del 6% segnalata', !bad.consistency.ok && bad.actions.some((a) => a.area === 'Coerenza riprese'), (bad.consistency.legDiff * 100).toFixed(1) + '%');
}

// --- regola della sella: verso il centro del range
{
  const fake = (knee, deltaMm, err) => ({
    metrics: { kneeExt: { mean: knee }, kneeBDC: {}, kneeMax: { mean: 110 }, hipMin: { mean: 55 }, torso: { mean: 40 }, shoulder: { mean: 90 }, elbowFlex: { mean: 20 }, ankleROM: {}, toeDownBDC: {}, kops: {}, hipVert: {}, cadence: { mean: 88 } },
    saddle: { deltaMm, rangeMm: [deltaMm - 12, deltaMm + 12], mmPerDeg: 2.4 }, mmPerPx: 1, crankBased: true, markerCoverage: err === 3 ? 1 : 0, body: { thighMm: 440, shankMm: 440 }, quality: {},
  });
  const both = (k, d, e) => combineReport({ side_right: fake(k, d, e), side_left: fake(k, d, e) }, 'road_race', 'high');
  const a = both(31.5, 8, 3);
  check('con adesivi, nel range ma vicino al limite: proposta per centrare', a.saddle.move === 8 && a.actions.find((x) => x.area === 'Altezza sella').level === 'consider');
  const b = both(28.5, 15, 3);
  check('con adesivi, fuori range entro il margine: si va comunque verso il centro', b.saddle.move === 15 && /prima \+10 mm/.test(b.actions.find((x) => x.area === 'Altezza sella').text));
  const c = both(27, 19, 7);
  check('senza adesivi, fuori range entro il margine: modifica prudente al 60%', c.saddle.move === Math.round(0.6 * 19), String(c.saddle.move));
  const d = both(35, 1, 3);
  check('al centro: nessuna modifica', d.saddle.move === 0 && d.actions.find((x) => x.area === 'Altezza sella').level === 'ok');
  const e = both(20, 36, 3);
  check('fuori range certo: azione verso il centro', e.saddle.move === 36 && e.actions.find((x) => x.area === 'Altezza sella').level === 'action');
}

// --- scala frontale dalla tibia
{
  const fps = 60, frames = [];
  const SH = 220; // tibia in px nel piano delle ginocchia
  for (let i = 0; i < fps * 12; i++) {
    const t = i / fps, a = 2 * Math.PI * 1.5 * t;
    const lm = Array.from({ length: 33 }, () => ({ x: 0, y: 0, v: 0.9 }));
    const set = (id, x, y) => { lm[id] = { x, y, v: 0.9 }; };
    set(23, 1050, 500); set(24, 870, 500); set(11, 1100, 250); set(12, 820, 250);
    for (const [kn, an, ft, x, ph] of [[25, 27, 31, 1060, 0], [26, 28, 32, 865, Math.PI]]) {
      const lift = (Math.cos(a + ph) + 1) / 2;
      const ky = 720 - 60 * lift;
      // la tibia si inclina verso la telecamera: lunghezza apparente da SH·cos(30°) a SH
      const app = SH * (0.866 + 0.134 * (1 - lift));
      set(kn, x, ky); set(an, x, ky + app); set(ft, x, ky + app + 40);
    }
    frames.push({ t, lm });
  }
  const r = analyzeFrontal(frames, { shankMm: 396 });
  check('frontale: scala dalla tibia (≈ 1,8 mm/px)', r.unit === 'mm' && r.scaleSource === 'shank' && Math.abs(r.mmPerPx - 396 / SH) < 0.04, r.mmPerPx?.toFixed(3));
  const r2 = analyzeFrontal(frames, {});
  check('frontale senza riprese laterali: in %', r2.unit === '%');
}

// --- guida: nitidezza
{
  const shot = 'side_right';
  const frames = makeRider({ fps: 30, seconds: 4, crankPx: 100 }).frames.map((f) => ({ t: f.t, lm: f.lm }));
  const g1 = evaluateFraming(frames, { shot, width: 1920, height: 1080, level: { roll: 0, pitch: 0 }, luma: 70, markers: null });
  check('guida: poca luce → avviso nitidezza (non bloccante)', g1.checks.find((c) => c.id === 'sharp')?.state === 'bad' && !g1.checks.find((c) => c.id === 'sharp').required);
  const g2 = evaluateFraming(frames, { shot, width: 1920, height: 1080, level: { roll: 0, pitch: 0 }, luma: 120, markers: { seen: 7, expected: 7, blur: 2.2 } });
  check('guida: adesivo strisciato → avviso nitidezza', g2.checks.find((c) => c.id === 'sharp')?.state === 'bad');
}

// --- confronto tra sessioni
{
  const mk = (date, knee, err) => ({ date, saddle: { suggested: 12 }, views: { side_right: { items: [{ key: 'kneeExt', unit: '°', value: knee, err, range: [30, 40] }, { key: 'torso', unit: '°', value: 42, err: 3 }] } } });
  const c = compareSessions(mk(1, 26, 3), mk(2, 35, 3));
  const k = c.rows.find((r) => r.key === 'kneeExt' && r.view === 'side_right');
  check('confronto: 9° con errore ±3° per lato → cambiamento reale', k.real && Math.abs(k.thr - Math.hypot(3, 3)) < 1e-9);
  const c2 = compareSessions(mk(1, 30, 7), mk(2, 35, 7));
  check('confronto: 5° senza adesivi (±7°) → entro l\'errore', c2.rows.find((r) => r.key === 'kneeExt').real === false);
}

console.log(failures ? `\n${failures} test falliti` : '\nTutti i test superati');
process.exit(failures ? 1 : 0);
