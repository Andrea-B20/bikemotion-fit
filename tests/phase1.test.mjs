// Test delle correzioni di fase 1: sbieco, picco, mosso, adesivi seguiti nel tempo, coerenza DX/SX,
// scala frontale dalla tibia, confronto tra sessioni.
// Esecuzione: node tests/phase1.test.mjs
import { analyzeSagittal, analyzeFrontal } from '../js/analysis.js';
import { combineReport } from '../js/report.js';
import { reliabilityOf } from '../js/reliability.js';
import { fitEllipseAxis } from '../js/geometry.js';
import { refineWithMarkers, createMarkerTracker, makeTarget, markerPlan } from '../js/markers.js';
import { evaluateFraming } from '../js/guide.js';
import { compareSessions } from '../mobile/sessions.js';
import { makeRider } from './synthetic-rider.mjs';

let failures = 0;
const check = (name, cond, info = '') => { console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${info ? '  — ' + info : ''}`); if (!cond) failures++; };
const opts = { crankLengthMm: 172.5, seatTubeDeg: 73, kneeTarget: [30, 40] };
const sp = (lm) => ({ x: lm[30].x + (lm[32].x - lm[30].x) * 0.7, y: lm[30].y + (lm[32].y - lm[30].y) * 0.7 });
const withCrank = (fr) => fr.map((f) => ({ ...f, extra: { spindle: sp(f.lm) }, mk: { hits: 7, expected: 7 } }));
const squeeze = (fr, deg) => { const c = Math.cos(deg * Math.PI / 180); return fr.map((f) => ({ ...f, lm: f.lm.map((p) => ({ ...p, x: 1000 + (p.x - 1000) * c })) })); };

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

// --- picco del ginocchio con rumore: l'errore sistematico verso "più esteso" si riduce
{
  let bias = 0;
  for (let k = 0; k < 4; k++) bias += analyzeSagittal(makeRider({ noise: 6, seconds: 12 }).frames, opts).metrics.kneeExt.mean - truth;
  bias /= 4;
  check('rumore 6 px: errore medio del picco < 0.6°', Math.abs(bias) < 0.6, bias.toFixed(2));
}

// --- mosso misurato dagli adesivi
{
  const fr = withCrank(base.frames).map((f) => ({ ...f, mk: { hits: 7, expected: 7, blur: { spindle: 20 } } }));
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
  const plan = markerPlan('side', 'right').filter((m) => ['knee', 'ankle', 'spindle'].includes(m.key));
  // pedivella (più lontana dal ginocchio) in 115,150 e caviglia in 102,122; il punto stimato della caviglia è
  // ambiguo, lo scambio va corretto
  const r = refineWithMarkers(img([{ x: 100, y: 42, rx: 3, ry: 3 }, { x: 102, y: 122, rx: 3, ry: 3 }, { x: 115, y: 150, rx: 3, ry: 3 }]), 1, lm, plan, target);
  check('adesivi: caviglia e pedivella assegnate bene', Math.abs(r.lm[28].y - 122) < 1 && Math.abs(r.extra.spindle.x - 115) < 1, JSON.stringify({ a: r.lm[28], s: r.extra.spindle }));
  // posa sbagliata: il punto della caviglia cade sull'adesivo della pedivella e viceversa → scambio corretto
  const lmSw = lm.slice(); lmSw[28] = { x: 112, y: 146, v: 0.9 }; lmSw[30] = { x: 90, y: 124, v: 0.9 }; lmSw[32] = { x: 110, y: 124, v: 0.9 };
  const rs = refineWithMarkers(img([{ x: 100, y: 42, rx: 3, ry: 3 }, { x: 102, y: 122, rx: 3, ry: 3 }, { x: 115, y: 150, rx: 3, ry: 3 }]), 1, lmSw, plan, target);
  check('adesivi: scambio caviglia/pedivella corretto', Math.abs(rs.lm[28].y - 122) < 1 && Math.abs(rs.extra.spindle.y - 150) < 1, JSON.stringify({ a: rs.lm[28], s: rs.extra.spindle }));
  // adesivo mosso: allungato in orizzontale
  const rb = refineWithMarkers(img([{ x: 100, y: 42, rx: 3, ry: 3 }, { x: 102, y: 122, rx: 3, ry: 3 }, { x: 115, y: 150, rx: 9, ry: 3 }]), 1, lm, plan, target);
  check('adesivi: mosso misurato dalla forma', rb.blur.spindle > 8 && rb.blur.spindleRel > 1.2, `${rb.blur.spindle.toFixed(1)} px, rel ${rb.blur.spindleRel.toFixed(2)}`);
  // tracciamento: un oggetto dello stesso colore compare lontano dalla traiettoria → scartato
  const tr = createMarkerTracker();
  const kneeOnly = plan.filter((m) => m.key === 'knee');
  const lmFar = lm.slice(); lmFar[26] = { x: 100, y: 40, v: 0.9 };
  for (let i = 0; i < 3; i++) refineWithMarkers(img([{ x: 100 + i * 4, y: 42, rx: 3, ry: 3 }]), 1, lmFar, kneeOnly, target, tr);
  const rj = refineWithMarkers(img([{ x: 93, y: 44, rx: 3, ry: 3 }]), 1, lmFar, kneeOnly, target, tr);
  check('adesivi: salto incoerente scartato', rj.hits === 0 && tr.jumps === 1, `hits ${rj.hits}, salti ${tr.jumps}`);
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
