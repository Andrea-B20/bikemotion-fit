// Report combinato delle tre riprese (lato destro, lato sinistro, frontale).
import { evaluateSagittal, evaluateFrontal } from './recommendations.js';

const fmt = (v, d = 0) => (Number.isFinite(v) ? v.toFixed(d) : '–');

/**
 * views: { side_right?: resultSagittal, side_left?: resultSagittal, front?: resultFrontal }
 */
export function combineReport(views, profileKey, intensity) {
  const ev = {};
  if (views.side_right) ev.side_right = evaluateSagittal(views.side_right, profileKey, intensity);
  if (views.side_left) ev.side_left = evaluateSagittal(views.side_left, profileKey, intensity);
  if (views.front) ev.front = evaluateFrontal(views.front);

  const actions = [];
  const sides = ['side_right', 'side_left'].filter((k) => views[k]);
  const tag = { side_right: 'DX', side_left: 'SX', front: 'Frontale' };

  // --- altezza sella: unisce i due lati
  const knee = Object.fromEntries(sides.map((k) => [k, views[k].metrics.kneeExt.mean]));
  const deltas = sides.map((k) => views[k].saddle?.deltaMm).filter(Number.isFinite);
  const ranges = sides.map((k) => views[k].saddle?.rangeMm).filter((r) => r && r.every(Number.isFinite));
  let saddle = null;
  if (deltas.length) {
    // intervallo comune ai due lati: la sella deve andare bene per entrambe le gambe
    const lo = Math.max(...ranges.map((r) => Math.min(...r)));
    const hi = Math.min(...ranges.map((r) => Math.max(...r)));
    const common = lo <= hi ? [lo, hi] : null;
    const avg = deltas.reduce((a, b) => a + b, 0) / deltas.length;
    // valore consigliato: la media dei lati (centra il range), riportata dentro l'intervallo comune se serve
    const suggested = common ? Math.min(hi, Math.max(lo, avg)) : avg;
    // modifica minima per entrare nel range con entrambe le gambe
    const minimal = common ? (lo > 0 ? lo : hi < 0 ? hi : 0) : avg;
    saddle = { perSide: Object.fromEntries(sides.map((k) => [k, views[k].saddle?.deltaMm])), average: avg, common, suggested, minimal };
  }

  const rel = Object.fromEntries(Object.entries(ev).map(([k, e]) => [k, e.reliability]));
  // margine: quello del lato più preciso (il lato con gli adesivi pesa di più)
  const uncs = sides.map((k) => ev[k].saddleUnc).filter(Number.isFinite);
  const saddleUnc = uncs.length ? Math.min(...uncs) : 0;
  // la modifica è "certa" se almeno un lato è fuori range oltre il proprio margine di errore
  const kneeItem = (k) => ev[k].items.find((i) => i.key === 'kneeExt');
  const saddleCertain = sides.some((k) => kneeItem(k).status !== 'ok' && kneeItem(k).certain);
  if (saddle) { saddle.unc = saddleUnc || null; saddle.certain = saddleCertain; }

  // coerenza tra le due riprese laterali: la lunghezza della gamba (coscia + tibia, in mm con la scala della
  // pedivella di ciascuna ripresa) deve coincidere. Si usa la somma perché un punto del ginocchio spostato
  // allunga un segmento e accorcia l'altro. Soglie = 95° percentile delle differenze tra due riprese buone
  // dello stesso ciclista nello studio in simulazione (tools/reliability-study.mjs): ≈ 5% di falsi allarmi.
  // Il controllo scopre solo errori grossolani (punti molto sbagliati, pedivella diversa tra i lati), non lo sbieco.
  let consistency = null;
  if (sides.length === 2) {
    const legOf = (k) => (views[k].body?.thighMm ?? NaN) + (views[k].body?.shankMm ?? NaN);
    const R = legOf('side_right'), L = legOf('side_left');
    if (Number.isFinite(R) && Number.isFinite(L)) {
      const diff = Math.abs(R - L) / ((R + L) / 2);
      const precise = sides.every((k) => rel[k].key === 'markers');
      const thr = precise ? 0.045 : 0.08;
      consistency = { legDiff: diff, threshold: thr, ok: diff <= thr };
      if (!consistency.ok) {
        actions.push({ priority: 2, area: 'Coerenza riprese', level: 'consider', views: ['DX', 'SX'], text: `Le due riprese laterali non sono coerenti: la gamba misura ${fmt(R)} mm a destra e ${fmt(L)} mm a sinistra (${(diff * 100).toFixed(0)}% di differenza, ammesso ${(thr * 100).toFixed(1).replace('.0', '')}%). In una delle due i punti sono stimati male o la lunghezza della pedivella è diversa: le differenze tra le gambe non sono attendibili. Rifai la ripresa con l'avviso di qualità.` });
      }
    }
  }

  if (sides.length === 2) {
    const diff = knee.side_right - knee.side_left;
    // differenza tra le gambe distinguibile solo se supera l'incertezza combinata dei due lati (minimo 6°)
    const eR = rel.side_right.err.knee, eL = rel.side_left.err.knee;
    const thr = Math.max(6, Math.round(Math.hypot(eR, eL)));
    if (Math.abs(diff) >= 6 && Math.abs(diff) < thr) {
      actions.push({ priority: 3, area: 'Asimmetria gambe', level: 'info', views: ['DX', 'SX'], text: `Differenza di ${Math.abs(diff).toFixed(0)}° tra le gambe (DX ${fmt(knee.side_right, 1)}°, SX ${fmt(knee.side_left, 1)}°), ma con l'incertezza di misura attuale (±${eR}° per lato) servono almeno ${thr}° per parlare di asimmetria. Per verificarla ripeti le due riprese laterali con gli adesivi.` });
    }
    if (Math.abs(diff) >= thr && consistency && !consistency.ok) {
      actions.push({ priority: 3, area: 'Asimmetria gambe', level: 'info', views: ['DX', 'SX'], text: `Differenza di ${Math.abs(diff).toFixed(0)}° tra le gambe (DX ${fmt(knee.side_right, 1)}°, SX ${fmt(knee.side_left, 1)}°), ma le due riprese non sono coerenti tra loro: rifai quella segnalata prima di trarre conclusioni.` });
    } else if (Math.abs(diff) >= thr) {
      const ext = diff < 0 ? 'destra' : 'sinistra';
      actions.push({ priority: 2, area: 'Asimmetria gambe', level: 'consider', views: ['DX', 'SX'], text: `La gamba ${ext} risulta più estesa di ${Math.abs(diff).toFixed(0)}° (DX ${fmt(knee.side_right, 1)}°, SX ${fmt(knee.side_left, 1)}°). Prima verifica che le due riprese siano identiche (stessa distanza, altezza e perpendicolarità) e, se possibile, usa gli adesivi. Se la differenza si conferma, le cause tipiche sono dismetria degli arti, tacchette in posizione diversa o bacino ruotato sulla sella: imposta l'altezza perché la gamba ${ext} non superi il range e fai valutare una dismetria prima di usare spessori sotto la tacchetta.` });
    }
  }

  if (saddle) {
    const s = saddle.suggested;
    const inRange = saddle.common && saddle.common[0] <= 0 && saddle.common[1] >= 0;
    // misura abbastanza precisa (adesivi, ginocchio ±5° o meglio): si può puntare al centro del range anche
    // quando lo scostamento è dentro il margine. Dopo la modifica il valore vero sta in 35 ± errore, cioè
    // ancora dentro 30–40° se l'errore è al massimo 5°; senza adesivi (±7°) potrebbe uscire dall'altra parte.
    const precise = sides.every((k) => rel[k].err.knee <= 5);
    const view = sides.map((k) => tag[k]);
    const step = (mm) => (Math.abs(mm) > 10 ? ` La modifica è grande: fai prima ${mm > 0 ? '+' : '−'}10 mm, rifai le riprese e segui il nuovo valore.` : ' Poi rifai le riprese per verificare.');
    const kneeTxt = sides.map((k) => `${tag[k]} ${fmt(knee[k], 1)}°`).join(', ');
    saddle.move = 0; // modifica da fare adesso (mm, + = alzare); 0 = lasciare così
    // senza adesivi la misura è meno precisa: si propone il 60% della stima verso il centro. Nello studio in
    // simulazione porta nel range ≈ 8 ciclisti su 10 (contro ≈ 5 su 10 fermandosi) e ne spinge fuori ≈ 3%,
    // anche ipotizzando un errore di MediaPipe di ±3° comune a tutti.
    const prudent = Math.round(0.6 * s);
    if (inRange && precise && Math.abs(s) >= 5) {
      saddle.move = s;
      actions.push({ priority: 1, area: 'Altezza sella', level: 'consider', views: view, text: `Altezza sella nel range per entrambe le gambe (ginocchio ${kneeTxt}), ma vicina al limite: per centrarla ${s > 0 ? 'alza' : 'abbassa'} di circa ${Math.abs(s).toFixed(0)} mm. Con la misura precisa degli adesivi è una modifica sicura e lascia margine a stanchezza e variazioni di giornata.${step(s)}` });
    } else if (inRange && !precise && Math.abs(prudent) >= 3) {
      saddle.move = prudent;
      actions.push({ priority: 1, area: 'Altezza sella', level: 'ok', views: view, text: `Altezza sella nel range (ginocchio ${kneeTxt}). Facoltativo: per avvicinarti al centro ${prudent > 0 ? 'alza' : 'abbassa'} di ${Math.abs(prudent)} mm (modifica prudente, misura senza adesivi).` });
    } else if (inRange) {
      actions.push({ priority: 1, area: 'Altezza sella', level: 'ok', views: view, text: `Altezza sella corretta per entrambe le gambe (ginocchio ${kneeTxt}).` });
    } else if (!saddleCertain && precise) {
      saddle.move = s;
      actions.push({ priority: 1, area: 'Altezza sella', level: 'consider', views: view, text: `La sella sembra da ${s > 0 ? 'alzare' : 'abbassare'}: lo scostamento dal range è entro il margine di errore (±${saddleUnc.toFixed(0)} mm), ma portarla verso il centro è comunque sicuro. ${s > 0 ? 'Alza' : 'Abbassa'} di circa ${Math.abs(s).toFixed(0)} mm.${step(s)}` });
    } else if (!saddleCertain) {
      saddle.move = Math.abs(prudent) >= 3 ? prudent : 0;
      actions.push({ priority: 1, area: 'Altezza sella', level: 'consider', views: view, text: `La sella risulta da ${s > 0 ? 'alzare' : 'abbassare'} di circa ${Math.abs(s).toFixed(0)} mm, ma lo scostamento dal range è entro il margine di errore della misura (±${saddleUnc.toFixed(0)} mm). Modifica prudente: ${s > 0 ? 'alza' : 'abbassa'} di ${Math.abs(prudent)} mm (60% della stima).${step(prudent)} Per una regolazione fine ${Object.values(rel).some((r) => r.key !== 'markers') ? 'usa gli adesivi' : 'ripeti le riprese'}.` });
    } else {
      saddle.move = saddle.common ? s : saddle.average;
      const txt = saddle.common
        ? `${s > 0 ? 'Alza' : 'Abbassa'} la sella di circa ${Math.abs(s).toFixed(0)} mm, verso il centro del range (almeno ${Math.abs(saddle.minimal).toFixed(0)} mm per entrarci; intervallo valido per entrambe le gambe: ${sg(saddle.common[0])} / ${sg(saddle.common[1])} mm).`
        : `${saddle.average > 0 ? 'Alza' : 'Abbassa'} la sella di circa ${Math.abs(saddle.average).toFixed(0)} mm (media dei due lati). Non esiste un'altezza che porti entrambe le gambe nel range: vedi asimmetria.`;
      actions.push({ priority: 1, area: 'Altezza sella', level: 'action', views: view, text: `${txt}${saddleUnc ? ` Margine della stima: ±${saddleUnc.toFixed(0)} mm.` : ''}${step(saddle.move)}` });
    }
  }

  // --- altre raccomandazioni laterali: unisce quelle uguali dei due lati
  const merged = new Map();
  for (const k of sides) {
    for (const r of ev[k].recommendations) {
      if (r.area === 'Altezza sella') continue;
      const key = r.area + '|' + r.level;
      if (merged.has(key)) merged.get(key).views.push(tag[k]);
      else merged.set(key, { ...r, views: [tag[k]] });
    }
  }
  actions.push(...merged.values());

  if (ev.front) for (const r of ev.front.recommendations) actions.push({ ...r, views: ['Frontale'] });

  // --- incroci tra viste
  const pel = views.front?.pelvis?.range;
  const highSaddle = sides.some((k) => views[k].metrics.kneeExt.mean < (intensity === 'low' ? 33 : 30));
  if (pel > 6 && highSaddle) {
    actions.push({ priority: 1, area: 'Conferma incrociata', level: 'action', views: ['Frontale', ...sides.map((k) => tag[k])], text: 'Il bacino oscilla in vista frontale e il ginocchio si estende troppo in vista laterale: due segnali concordi di sella troppo alta.' });
  }

  actions.sort((a, b) => a.priority - b.priority || levelRank(a.level) - levelRank(b.level));

  // --- riepilogo
  const allItems = Object.values(ev).flatMap((e) => e.items);
  const summary = {
    ok: allItems.filter((i) => i.status === 'ok').length,
    out: allItems.filter((i) => i.status === 'low' || i.status === 'high').length,
    toDo: actions.filter((a) => a.level === 'action').length,
  };
  summary.reliability = rel;
  summary.consistency = consistency;
  return { evaluations: ev, actions, saddle, knee, summary, reliability: rel, consistency };
}

const levelRank = (l) => ({ action: 0, consider: 1, info: 2, ok: 3 }[l] ?? 4);
const sg = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(0)}`;
