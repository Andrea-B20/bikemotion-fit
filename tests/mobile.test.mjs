// Test della guida live, della livella, degli adesivi e del report combinato.
// Esecuzione: node tests/mobile.test.mjs
import { evaluateFraming, levelFromGravity, cadenceFrom, SHOTS } from '../js/guide.js';
import { findMarker, makeTarget, refineWithMarkers, markerPlan } from '../js/markers.js';
import { analyzeSagittal } from '../js/analysis.js';
import { combineReport } from '../js/report.js';
import { evaluateSagittal } from '../js/recommendations.js';
import { reliabilityOf } from '../js/reliability.js';
import { makeRider } from './synthetic-rider.mjs';

let failures = 0;
const check = (name, cond, info = '') => { console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${info ? '  — ' + info : ''}`); if (!cond) failures++; };

const W = 1920, H = 1080;
const base = makeRider({ fps: 30, seconds: 4 });
const buf = (frames) => frames.map((f) => ({ t: f.t, lm: f.lm }));
const ctxOk = { width: W, height: H, level: { roll: 0.5, pitch: 1 }, luma: 120 };

// --- guida: ripresa corretta
{
  const r = evaluateFraming(buf(base.frames), { ...ctxOk, shot: 'side_right' });
  const bad = r.checks.filter((c) => c.state === 'bad').map((c) => c.id + ': ' + c.msg);
  check('ripresa corretta → pronta', r.ready, bad.join(' | '));
  check('cadenza stimata ≈ 90 rpm', Math.abs(r.metrics.cadence - 90) < 4, r.metrics.cadence?.toFixed(1));
}
// --- lato sbagliato
{
  const r = evaluateFraming(buf(base.frames), { ...ctxOk, shot: 'side_left' });
  check('lato sbagliato rilevato', r.checks.find((c) => c.id === 'side').state === 'bad' && !r.ready, r.primary);
}
// --- telefono in verticale
{
  const r = evaluateFraming(buf(base.frames), { ...ctxOk, width: 1080, height: 1920, shot: 'side_right' });
  check('verticale in vista laterale → ruota il telefono', /orizzontale/.test(r.primary), r.primary);
}
// --- piedi tagliati
{
  const shifted = base.frames.map((f) => ({ t: f.t, lm: f.lm.map((p) => ({ ...p, y: p.y + 220 })) }));
  const r = evaluateFraming(shifted, { ...ctxOk, shot: 'side_right' });
  check('piedi fuori in basso', /piedi/.test(r.checks.find((c) => c.id === 'frame').msg) && r.checks.find((c) => c.id === 'frame').state === 'bad', r.primary);
}
// --- ciclista piccolo
{
  const small = base.frames.map((f) => ({ t: f.t, lm: f.lm.map((p) => ({ ...p, x: 960 + (p.x - 960) * 0.45, y: 540 + (p.y - 540) * 0.45 })) }));
  const r = evaluateFraming(small, { ...ctxOk, shot: 'side_right' });
  check('ciclista troppo piccolo → avvicinati', r.checks.find((c) => c.id === 'size').state === 'bad', r.checks.find((c) => c.id === 'size').msg);
}
// --- non perpendicolare (anca e spalla lontane spostate indietro)
{
  const skew = base.frames.map((f) => ({ t: f.t, lm: f.lm.map((p, i) => (i === 23 || i === 11 ? { ...p, x: p.x - 70 } : p)) }));
  const r = evaluateFraming(skew, { ...ctxOk, shot: 'side_right' });
  const c = r.checks.find((x) => x.id === 'perp');
  check('ripresa di sbieco rilevata', c.state === 'bad' && /anteriore/.test(c.msg), c.msg);
}
// --- livella e luce
{
  const r = evaluateFraming(buf(base.frames), { ...ctxOk, level: { roll: 5, pitch: 0 }, shot: 'side_right' });
  check('telefono storto → raddrizza', r.checks.find((c) => c.id === 'level').state === 'bad' && !r.ready);
  const d = evaluateFraming(buf(base.frames), { ...ctxOk, luma: 30, shot: 'side_right' });
  check('troppo buio', /buio/.test(d.checks.find((c) => c.id === 'light').msg) && !d.ready);
  const s = evaluateFraming(buf(base.frames.slice(0, 3)), { ...ctxOk, shot: 'side_right' });
  check('pochi dati → nessun crash, non pronta', !s.ready);
  const still = base.frames.map((f) => ({ t: f.t, lm: base.frames[0].lm }));
  const p = evaluateFraming(still, { ...ctxOk, shot: 'side_right' });
  check('fermo → inizia a pedalare', /pedalare/.test(p.primary) && !p.ready, p.primary);
}
{
  const a = levelFromGravity({ x: 0, y: 9.81, z: 0 }, 0);
  check('livella: verticale in bolla', Math.abs(a.roll) < 0.01 && Math.abs(a.pitch) < 0.01);
  const s5 = Math.sin(5 * Math.PI / 180), c5 = Math.cos(5 * Math.PI / 180);
  const b = levelFromGravity({ x: -9.81 * s5, y: 9.81 * c5, z: 0 }, 0);
  const bi = levelFromGravity({ x: 9.81 * s5, y: -9.81 * c5, z: 0 }, 0);
  check('livella: rotazione 5° (anche con segno invertito)', Math.abs(b.roll - 5) < 0.01 && Math.abs(bi.roll - 5) < 0.01, `${b.roll.toFixed(2)} ${bi.roll.toFixed(2)}`);
  const l = levelFromGravity({ x: 9.81, y: 0, z: 0 }, 90);
  check('livella: orizzontale in bolla', Math.abs(l.roll) < 0.01);
  const p = levelFromGravity({ x: 0, y: 9.81 * c5, z: 9.81 * s5 }, 0);
  check('livella: fotocamera verso il basso → pitch +5', Math.abs(p.pitch - 5) < 0.01);
}

// --- adesivi: immagine sintetica con un cerchio verde
{
  const w = 200, h = 120, data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { data[i * 4] = 90; data[i * 4 + 1] = 80; data[i * 4 + 2] = 70; data[i * 4 + 3] = 255; }
  const dot = (cx, cy, r, rgb) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) { const k = (y * w + x) * 4; data[k] = rgb[0]; data[k + 1] = rgb[1]; data[k + 2] = rgb[2]; } };
  dot(60, 50, 4, [90, 255, 60]); dot(150, 80, 4, [90, 255, 60]); dot(100, 30, 4, [255, 120, 30]);
  const img = { width: w, height: h, data };
  const t = makeTarget({ h: 100 });
  const f = findMarker(img, 64, 54, 15, t);
  check('adesivo verde trovato vicino al punto', f && Math.abs(f.x - 60) < 0.6 && Math.abs(f.y - 50) < 0.6, f && `${f.x.toFixed(1)},${f.y.toFixed(1)}`);
  check('adesivo di altro colore ignorato', !findMarker(img, 100, 30, 10, t));
  check('nessun adesivo fuori raggio', !findMarker(img, 20, 100, 10, t));
  const lm = Array.from({ length: 33 }, () => ({ x: 0, y: 0, v: 0.9 }));
  lm[26] = { x: 128, y: 108, v: 0.9 }; // ginocchio dx in coordinate video (k = 0.5)
  const r = refineWithMarkers(img, 0.5, lm, markerPlan('side', 'right'), t);
  check('ginocchio agganciato all\'adesivo', r.lm[26].marker && Math.abs(r.lm[26].x - 120) < 1.5 && Math.abs(r.lm[26].y - 100) < 1.5, `${r.lm[26].x},${r.lm[26].y}`);
}

// --- report combinato con asimmetria
{
  const opts = { crankLengthMm: 172.5, seatTubeDeg: 73, kneeTarget: [30, 40] };
  const right = analyzeSagittal(makeRider({ fps: 30, seconds: 12 }).frames, opts);
  const a = 73 * Math.PI / 180;
  const left = analyzeSagittal(makeRider({ fps: 30, seconds: 12, hip: { x: 913 - 16 * Math.cos(a), y: 365 - 16 * Math.sin(a) } }).frames, opts);
  const rep = combineReport({ side_right: right, side_left: left }, 'road_race', 'high');
  console.log(`     ginocchio DX ${rep.knee.side_right.toFixed(1)}° SX ${rep.knee.side_left.toFixed(1)}°, sella suggerita ${rep.saddle.suggested.toFixed(1)} mm, comune ${rep.saddle.common?.map((v) => v.toFixed(0))}`);
  check('report: asimmetria segnalata', rep.actions.some((x) => x.area === 'Asimmetria gambe'));
  check('report: azione sella presente', rep.actions.some((x) => x.area === 'Altezza sella'));
  check('report: sella suggerita dentro l\'intervallo comune', !rep.saddle.common || (rep.saddle.suggested >= rep.saddle.common[0] - 1e-9 && rep.saddle.suggested <= rep.saddle.common[1] + 1e-9));
  check('report: raccomandazioni uguali unite (DX+SX)', rep.actions.some((x) => x.views?.length === 2 && x.area !== 'Altezza sella' && x.area !== 'Asimmetria gambe'));
}

// --- affidabilità con e senza adesivi
{
  const opts = { crankLengthMm: 172.5, seatTubeDeg: 73, kneeTarget: [30, 40] };
  const a = 73 * Math.PI / 180;
  // sella leggermente bassa: ginocchio ~42-43° (appena fuori dal range 30–40)
  const rider = makeRider({ fps: 30, seconds: 12, hip: { x: 913 + 0 * Math.cos(a), y: 365 + 0 } });
  const lowish = makeRider({ fps: 30, seconds: 12, hip: { x: 913 - 4 * Math.cos(a), y: 365 - 4 * Math.sin(a) } });
  const withMk = (frames, hits) => frames.map((f) => ({ ...f, mk: { hits, expected: 7 } }));
  const rNo = analyzeSagittal(rider.frames, opts);
  const rMk = analyzeSagittal(withMk(rider.frames, 7), opts);
  const rPart = analyzeSagittal(withMk(rider.frames, 3), opts);
  check('copertura adesivi: senza → senza adesivi', reliabilityOf(rNo).key === 'markerless');
  check('copertura adesivi: tutti trovati → con adesivi', reliabilityOf(rMk).key === 'markers', rMk.markerCoverage.toFixed(2));
  check('copertura adesivi: parziale', reliabilityOf(rPart).key === 'partial', rPart.markerCoverage.toFixed(2));
  check('sensibilità sella 2–3,5 mm/°', rNo.saddle.mmPerDeg > 2 && rNo.saddle.mmPerDeg < 3.5, rNo.saddle.mmPerDeg.toFixed(2));
  const eNo = evaluateSagittal(rNo, 'road_race', 'high'), eMk = evaluateSagittal(rMk, 'road_race', 'high');
  console.log(`     ginocchio ${rNo.metrics.kneeExt.mean.toFixed(1)}°: margine sella senza adesivi ±${eNo.saddleUnc.toFixed(0)} mm, con adesivi ±${eMk.saddleUnc.toFixed(0)} mm`);
  check('margine sella più ampio senza adesivi', eNo.saddleUnc > 2 * eMk.saddleUnc);
  const l = analyzeSagittal(lowish.frames, opts);
  const lMk = analyzeSagittal(withMk(lowish.frames, 7), opts);
  const eL = evaluateSagittal(l, 'road_race', 'high'), eLMk = evaluateSagittal(lMk, 'road_race', 'high');
  const sNo = eL.recommendations.find((r) => r.area === 'Altezza sella'), sMk = eLMk.recommendations.find((r) => r.area === 'Altezza sella');
  console.log(`     ginocchio ${l.metrics.kneeExt.mean.toFixed(1)}°: senza adesivi → ${sNo.level}, con adesivi → ${sMk.level}`);
  check('poco fuori range: senza adesivi "da verificare"', sNo.level === 'consider' && /errore di misura/.test(sNo.text));
  check('poco fuori range: con adesivi azione', sMk.level === 'action');
}

console.log(failures ? `\n${failures} test falliti` : '\nTutti i test superati');
process.exit(failures ? 1 : 0);
