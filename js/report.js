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

  // coerenza tra le due riprese laterali: coscia e gamba in mm (scala dalla pedivella di ciascuna ripresa)
  // devono coincidere; se no, una delle due è in prospettiva o con punti sbagliati
  let consistency = null;
  if (sides.length === 2) {
    const len = (k) => ({ thigh: views[k].body?.thighMm, shank: views[k].body?.shankMm });
    const R = len('side_right'), L = len('side_left');
    const rd = (a, b) => (Number.isFinite(a) && Number.isFinite(b) ? Math.abs(a - b) / ((a + b) / 2) : null);
    const dThigh = rd(R.thigh, L.thigh), dShank = rd(R.shank, L.shank);
    const worst = Math.max(dThigh ?? 0, dShank ?? 0);
    const precise = sides.every((k) => rel[k].key === 'markers');
    const thr = precise ? 0.03 : 0.06;
    if (dThigh != null || dShank != null) {
      consistency = { thighDiff: dThigh, shankDiff: dShank, threshold: thr, ok: worst <= thr };
      if (!consistency.ok) {
        const seg = (dThigh ?? 0) >= (dShank ?? 0) ? ['coscia', R.thigh, L.thigh] : ['gamba', R.shank, L.shank];
        actions.push({ priority: 2, area: 'Coerenza riprese', level: 'consider', views: ['DX', 'SX'], text: `Le due riprese laterali non sono coerenti: la ${seg[0]} misura ${fmt(seg[1])} mm a destra e ${fmt(seg[2])} mm a sinistra (${(worst * 100).toFixed(0)}% di differenza, ammesso ${(thr * 100).toFixed(0)}%). Una delle due è probabilmente di sbieco o con punti stimati male: le differenze tra le gambe non sono attendibili. Rifai la ripresa con l'avviso di qualità.` });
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
    if (inRange) {
      actions.push({ priority: 1, area: 'Altezza sella', level: 'ok', views: sides.map((k) => tag[k]), text: `Altezza sella corretta per entrambe le gambe (ginocchio ${sides.map((k) => `${tag[k]} ${fmt(knee[k], 1)}°`).join(', ')}).` });
    } else if (!saddleCertain) {
      actions.push({ priority: 1, area: 'Altezza sella', level: 'consider', views: sides.map((k) => tag[k]), text: `La sella risulta da ${s > 0 ? 'alzare' : 'abbassare'} di circa ${Math.abs(s).toFixed(0)} mm, ma lo scostamento dal range è entro il margine di errore della misura (±${saddleUnc.toFixed(0)} mm): la modifica non è certa. ${Object.values(rel).some((r) => r.key !== 'markers') ? 'Ripeti le riprese laterali con gli adesivi' : 'Ripeti le riprese'} oppure prova un passo di 3 mm e valuta le sensazioni.` });
    } else {
      const txt = saddle.common
        ? `${s > 0 ? 'Alza' : 'Abbassa'} la sella di circa ${Math.abs(s).toFixed(0)} mm (almeno ${Math.abs(saddle.minimal).toFixed(0)} mm per entrare nel range; intervallo valido per entrambe le gambe: ${sg(saddle.common[0])} / ${sg(saddle.common[1])} mm).`
        : `${saddle.average > 0 ? 'Alza' : 'Abbassa'} la sella di circa ${Math.abs(saddle.average).toFixed(0)} mm (media dei due lati). Non esiste un'altezza che porti entrambe le gambe nel range: vedi asimmetria.`;
      actions.push({ priority: 1, area: 'Altezza sella', level: 'action', views: sides.map((k) => tag[k]), text: `${txt}${saddleUnc ? ` Margine della stima: ±${saddleUnc.toFixed(0)} mm.` : ''} Procedi a passi di 3–5 mm e rifai la ripresa.` });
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
