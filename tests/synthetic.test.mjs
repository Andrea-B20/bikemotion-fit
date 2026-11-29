// Test numerici del motore di analisi con un ciclista sintetico di geometria nota.
// Esecuzione: node tests/synthetic.test.mjs
import { analyzeSagittal, analyzeFrontal } from '../js/analysis.js';
import { evaluateSagittal, evaluateFrontal, PROFILES, startingPoints } from '../js/recommendations.js';
import { fitCircle } from '../js/geometry.js';
import { makeRider } from './synthetic-rider.mjs';

let failures = 0;
function check(name, cond, info = '') {
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${info ? '  — ' + info : ''}`);
  if (!cond) failures++;
}

// --- 1. fit del cerchio
{
  const pts = Array.from({ length: 50 }, (_, i) => ({ x: 10 + 5 * Math.cos(i / 8), y: -3 + 5 * Math.sin(i / 8) }));
  const c = fitCircle(pts);
  check('fitCircle ritrova centro e raggio', Math.abs(c.cx - 10) < 1e-6 && Math.abs(c.cy + 3) < 1e-6 && Math.abs(c.r - 5) < 1e-6);
}

// --- 2. ciclista senza rumore
const base = makeRider();
const trueMin = Math.min(...base.truth), trueMax = Math.max(...base.truth);
const opts = { crankLengthMm: 172.5, seatTubeDeg: 73, kneeTarget: [30, 40] };
const r0 = analyzeSagittal(base.frames, opts);
check('lato rilevato = destro', r0.side === 'right');
check('direzione di marcia = destra', r0.facing === 1);
check('movimento centrale ritrovato', Math.hypot(r0.bb.x - base.BB.x, r0.bb.y - base.BB.y) < 1, `${r0.bb.x.toFixed(1)}, ${r0.bb.y.toFixed(1)}`);
check('scala da pedivella (1.725 mm/px)', Math.abs(r0.mmPerPx - 1.725) < 0.01, r0.mmPerPx.toFixed(4));
check('cadenza ≈ 90 rpm', Math.abs(r0.metrics.cadence.mean - 90) < 1, r0.metrics.cadence.mean.toFixed(2));
check('n° cicli ≈ 29', r0.cycles.length >= 28, String(r0.cycles.length));
check('estensione max ginocchio corretta (±0.5°)', Math.abs(r0.metrics.kneeExt.mean - trueMin) < 0.5, `${r0.metrics.kneeExt.mean.toFixed(2)} vs ${trueMin.toFixed(2)}`);
check('flessione max ginocchio corretta (±0.5°)', Math.abs(r0.metrics.kneeMax.mean - trueMax) < 0.5, `${r0.metrics.kneeMax.mean.toFixed(2)} vs ${trueMax.toFixed(2)}`);
check('angolo busto = 40°', Math.abs(r0.metrics.torso.mean - 40) < 0.5, r0.metrics.torso.mean.toFixed(2));
check('coscia ≈ 440 mm', Math.abs(r0.body.thighMm - 255 * 1.725) < 3, r0.body.thighMm.toFixed(1));
check('arretramento anca ≈ 150 mm', Math.abs(r0.body.hipBehindBBmm - 87 * 1.725) < 2, r0.body.hipBehindBBmm.toFixed(1));
check('estensione vicino a ore 6 (crank 150–200°)', r0.metrics.kneeExtCrank.mean > 140 && r0.metrics.kneeExtCrank.mean < 210, r0.metrics.kneeExtCrank.mean.toFixed(1));
check('nessun avviso di qualità grave', !r0.quality.warnings.some((w) => w.level === 'warn'), JSON.stringify(r0.quality.warnings.map((w) => w.text)));

// --- 3. correzione sella: applico Δ lungo il piantone e ricontrollo
{
  const lowRider = makeRider({ hip: { x: 913 + 20 * Math.cos(73 * Math.PI / 180), y: 365 + 20 * Math.sin(73 * Math.PI / 180) } }); // sella più bassa di 20 px
  const rl = analyzeSagittal(lowRider.frames, opts);
  const delta = rl.saddle.deltaMm;
  console.log(`     sella bassa: flessione ${rl.metrics.kneeExt.mean.toFixed(1)}°, Δ consigliato ${delta.toFixed(1)} mm`);
  const dpx = delta / rl.mmPerPx, a = (73 * Math.PI) / 180;
  const fixed = makeRider({ hip: { x: 913 + 20 * Math.cos(a) - dpx * Math.cos(a), y: 365 + 20 * Math.sin(a) - dpx * Math.sin(a) } });
  const rf = analyzeSagittal(fixed.frames, opts);
  check('dopo la correzione la flessione è ≈ 35° (±1°)', Math.abs(rf.metrics.kneeExt.mean - 35) < 1, rf.metrics.kneeExt.mean.toFixed(2));
  const ev = evaluateSagittal(rl, 'road_race', 'high');
  console.log('     raccomandazione:', ev.recommendations[0].text);
}

// --- 4. rumore di 3 px e ciclista verso sinistra, 30 fps
{
  const noisy = makeRider({ noise: 3, facing: -1, fps: 30, hip: { x: 1087, y: 365 } });
  const tm = Math.min(...noisy.truth);
  const rn = analyzeSagittal(noisy.frames, opts);
  check('verso sinistra rilevato', rn.facing === -1);
  check('con rumore 3 px estensione entro ±2.5°', Math.abs(rn.metrics.kneeExt.mean - tm) < 2.5, `${rn.metrics.kneeExt.mean.toFixed(2)} vs ${tm.toFixed(2)} (sd cicli ${rn.metrics.kneeExt.sd.toFixed(2)})`);
  check('con rumore Δ sella stimato', Number.isFinite(rn.saddle.deltaMm));
}

// --- 5. raccomandazioni e profili
{
  const ev = evaluateSagittal(r0, 'road_race', 'high');
  check('valutazione produce metriche', ev.items.length >= 8);
  check('busto 40° ok per agonismo', ev.items.find((i) => i.key === 'torso').status === 'ok');
  const evtt = evaluateSagittal(r0, 'tt', 'high');
  check('busto 40° troppo alto per crono', evtt.items.find((i) => i.key === 'torso').status === 'high');
  check('tutti i profili hanno i range', Object.values(PROFILES).every((p) => p.torso && p.hipMin && p.shoulder && p.elbowFlex));
  const sp = startingPoints({ inseamMm: 850, trochMm: 920, heightMm: 1800 });
  check('LeMond 0.883 × 850 = 750.6', Math.abs(sp.lemond - 750.55) < 0.1);
}

// --- 6. vista frontale sintetica con valgismo a sinistra
{
  const fps = 60, frames = [];
  for (let i = 0; i < fps * 20; i++) {
    const t = i / fps, a = 2 * Math.PI * 1.5 * t;
    const lm = Array.from({ length: 33 }, () => ({ x: 0, y: 0, v: 0.9 }));
    const set = (id, x, y) => { lm[id] = { x, y, v: 0.9 }; };
    const tilt = 2 * Math.sin(a); // px
    set(23, 1050, 500 + tilt); set(24, 870, 500 - tilt); // anca sinistra (immagine dx in vista frontale)
    set(11, 1100, 250); set(12, 820, 250);
    // ginocchio sinistro: si sposta verso l'interno (verso x=960) in spinta
    const lift = (Math.cos(a) + 1) / 2; // 1 = PMS
    set(25, 1060 - 35 * Math.sin(a) * (Math.sin(a) > 0 ? 1 : 0.3), 720 - 60 * lift);
    set(26, 865, 720 - 60 * ((Math.cos(a + Math.PI) + 1) / 2));
    set(27, 1060, 930); set(28, 860, 930); set(31, 1065, 980); set(32, 855, 980);
    frames.push({ t, lm });
  }
  const rf = analyzeFrontal(frames, {});
  const ev = evaluateFrontal(rf);
  check('frontale: cicli rilevati', rf.legs.l.cycles.length >= 25, String(rf.legs.l.cycles.length));
  check('frontale: ginocchio sinistro mediale (valgo)', rf.legs.l.devPush.mean < 0, rf.legs.l.devPush.mean.toFixed(2) + ' %');
  check('frontale: ginocchio destro allineato', Math.abs(rf.legs.r.devPush.mean) < 1, rf.legs.r.devPush.mean.toFixed(2) + ' %');
  check('frontale: raccomandazione valgismo', ev.recommendations.some((r) => /interno/.test(r.text)));
}

// --- 7. scambio di etichetta tra le gambe
{
  const clean = makeRider({ fps: 30, seconds: 12 });
  const ref = analyzeSagittal(clean.frames, opts).metrics.kneeExt.mean;
  const sw = [[25, 26], [27, 28], [29, 30], [31, 32]];
  // scambia le etichette in blocchi di fotogrammi (come quando il modello confonde le gambe)
  const broken = clean.frames.map((f, i) => {
    if (i % 40 < 8) return f;
    if (Math.floor(i / 40) % 2 === 0) return f;
    const lm = f.lm.slice(); for (const [a, b] of sw) [lm[a], lm[b]] = [lm[b], lm[a]]; return { ...f, lm };
  });
  const naive = analyzeSagittal(broken.map((f) => ({ ...f })), { ...opts, side: 'right' });
  check('scambi gambe corretti: estensione invariata', Math.abs(naive.metrics.kneeExt.mean - ref) < 0.5, `${naive.metrics.kneeExt.mean.toFixed(2)} vs ${ref.toFixed(2)}, ${naive.quality.warnings.map((w) => w.text).join(' ')}`);
}

console.log(failures ? `\n${failures} test falliti` : '\nTutti i test superati');
process.exit(failures ? 1 : 0);
