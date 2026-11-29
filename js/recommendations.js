// Profili di disciplina, range di riferimento e generazione delle raccomandazioni.
import { reliabilityOf, errFor } from './reliability.js';
// Ogni range riporta il livello di evidenza (vedi docs/RICERCA_MESSA_IN_SELLA.md).

export const KNEE_TARGET = {
  // Swart & Holliday 2019; Ferrer-Roca 2012 (dinamico, al punto morto inferiore)
  high: [30, 40],
  low: [33, 43],
};

export const PROFILES = {
  road_endurance: {
    label: 'Strada – endurance / granfondo', seatTube: 73,
    torso: [40, 55], hipMin: [50, 65], shoulder: [80, 100], elbowFlex: [15, 30],
  },
  road_race: {
    label: 'Strada – agonismo', seatTube: 73.5,
    torso: [30, 45], hipMin: [45, 60], shoulder: [80, 100], elbowFlex: [15, 30],
  },
  tt: {
    label: 'Crono / triathlon (posizione aero)', seatTube: 77,
    torso: [8, 25], hipMin: [40, 55], shoulder: [80, 100], elbowFlex: [70, 100],
  },
  gravel: {
    label: 'Gravel / ciclocross', seatTube: 73,
    torso: [35, 55], hipMin: [48, 65], shoulder: [75, 100], elbowFlex: [15, 35],
  },
  mtb_xc: {
    label: 'MTB XC / marathon', seatTube: 74,
    torso: [35, 50], hipMin: [48, 65], shoulder: [75, 100], elbowFlex: [15, 35],
  },
};

const EVID = { sci: 'scientifica', prat: 'pratica', ind: 'indicativa', info: 'informativa' };

function status(v, range) {
  if (!Number.isFinite(v) || !range) return 'na';
  if (v < range[0]) return 'low';
  if (v > range[1]) return 'high';
  return 'ok';
}

const f0 = (v) => (Number.isFinite(v) ? v.toFixed(0) : '–');
const f1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : '–');

/** Stato rispetto al range e certezza rispetto all'incertezza di misura. */
function applyCertainty(items, rel) {
  for (const it of items) {
    it.status = it.range ? status(it.value, it.range) : 'info';
    it.err = errFor(rel, it.key, it.unit);
    it.certain = true;
    if (it.err != null && Number.isFinite(it.value) && it.range) {
      if (it.status === 'low') it.certain = it.value < it.range[0] - it.err;
      if (it.status === 'high') it.certain = it.value > it.range[1] + it.err;
      if (it.status === 'ok') it.certain = it.value - it.err >= it.range[0] && it.value + it.err <= it.range[1];
    }
  }
}

/** Le azioni basate su valori fuori range ma entro il margine di errore diventano "da verificare". */
function downgradeUncertain(recs, items, rel) {
  return recs.map((r) => {
    if (!r.metric || r.level !== 'action') return r;
    const it = items.find((i) => i.key === r.metric);
    if (!it || it.certain) return r;
    return { ...r, level: 'consider', text: `${r.text} Lo scostamento è entro il margine di errore della misura (±${it.err}${it.unit === '°' ? '°' : ' ' + it.unit}, ${rel.label.toLowerCase()}): conferma prima di intervenire.` };
  });
}

/** Costruisce l'elenco delle metriche valutate per la vista laterale. */
export function evaluateSagittal(res, profileKey, intensity = 'high', rel = reliabilityOf(res)) {
  const prof = PROFILES[profileKey];
  const kt = KNEE_TARGET[intensity];
  const m = res.metrics;
  const hasMm = !!res.mmPerPx;
  const items = [
    {
      key: 'kneeExt', group: 'Gamba', label: 'Flessione ginocchio in massima estensione', unit: '°',
      value: m.kneeExt.mean, sd: m.kneeExt.sd, range: kt, evidence: EVID.sci,
      hint: 'Parametro chiave per l\'altezza sella. Range dinamico (video) per l\'intensità selezionata.',
    },
    res.crankBased && {
      key: 'kneeBDC', group: 'Gamba', label: 'Flessione ginocchio a ore 6 (PMI)', unit: '°',
      value: m.kneeBDC.mean, sd: m.kneeBDC.sd, range: kt, evidence: EVID.sci,
      hint: 'Misura con pedivella in linea col piantone/verticale. Di norma 1–3° più flessa della massima estensione.',
    },
    {
      key: 'kneeMax', group: 'Gamba', label: 'Flessione massima ginocchio (PMS)', unit: '°',
      value: m.kneeMax.mean, sd: m.kneeMax.sd, range: [100, 120], evidence: EVID.prat,
      hint: 'Riferimento Retül ≈ 110 ± 3°. Valori alti → sella bassa o pedivelle lunghe.',
    },
    {
      key: 'ankleROM', group: 'Gamba', label: 'Escursione della caviglia', unit: '°',
      value: m.ankleROM.mean, sd: m.ankleROM.sd, range: null, evidence: EVID.info,
      hint: 'Stile individuale. Il tracking del piede è il meno preciso (errori 2D maggiori).',
    },
    {
      key: 'toeDownBDC', group: 'Gamba', label: 'Inclinazione del piede a ore 6 (punta in giù +)', unit: '°',
      value: m.toeDownBDC.mean, sd: m.toeDownBDC.sd, range: null, evidence: EVID.info,
      hint: 'Angolo tallone→punta rispetto all\'orizzontale. Molto alto insieme a ginocchio iperesteso = compensazione di sella alta.',
    },
    {
      key: 'hipMin', group: 'Busto', label: 'Angolo anca chiuso (PMS)', unit: '°',
      value: m.hipMin.mean, sd: m.hipMin.sd, range: prof.hipMin, evidence: EVID.prat,
      hint: 'Spalla–anca–ginocchio al punto più chiuso. Troppo chiuso → perdita di potenza, respirazione, impingement.',
    },
    {
      key: 'torso', group: 'Busto', label: 'Angolo del busto sull\'orizzontale', unit: '°',
      value: m.torso.mean, sd: m.torso.sd, range: prof.torso, evidence: EVID.prat,
      hint: 'Linea anca→spalla. Più basso = più aerodinamico ma richiede flessibilità.',
    },
    {
      key: 'shoulder', group: 'Braccia', label: 'Angolo della spalla (busto–braccio)', unit: '°',
      value: m.shoulder.mean, sd: m.shoulder.sd, range: prof.shoulder, evidence: EVID.ind,
      hint: 'Anca–spalla–gomito. Nessun range validato scientificamente: riferimento pratico.',
    },
    {
      key: 'elbowFlex', group: 'Braccia', label: 'Flessione del gomito', unit: '°',
      value: m.elbowFlex.mean, sd: m.elbowFlex.sd, range: prof.elbowFlex, evidence: EVID.prat,
      hint: 'Strada sulle leve 20–30° (Burt). Braccia tese = nessuna ammortizzazione.',
    },
    hasMm && res.crankBased && {
      key: 'kops', group: 'Posizione', label: 'Ginocchio rispetto al perno pedale a ore 3', unit: 'mm',
      value: m.kops.mean, sd: m.kops.sd, range: null, evidence: EVID.info,
      hint: 'Centro articolare del ginocchio (+ davanti, − dietro). Il KOPS classico usa la parte anteriore del ginocchio, ≈ 3–4 cm più avanti; non è un criterio validato.',
    },
    hasMm && {
      key: 'hipVert', group: 'Posizione', label: 'Oscillazione verticale del bacino', unit: 'mm',
      value: m.hipVert.mean, sd: m.hipVert.sd, range: [0, 20], evidence: EVID.ind,
      hint: 'Escursione verticale del punto dell\'anca per ciclo. Elevata → sella alta o instabilità.',
    },
    {
      key: 'cadence', group: 'Posizione', label: 'Cadenza', unit: 'rpm',
      value: m.cadence.mean, sd: m.cadence.sd, range: null, evidence: EVID.info,
      hint: 'Ripresa consigliata a 75–95 rpm.',
    },
  ].filter(Boolean);

  applyCertainty(items, rel);
  const saddleUnc = res.saddle && Number.isFinite(res.saddle.mmPerDeg) ? rel.err.knee * res.saddle.mmPerDeg : null;
  const recommendations = downgradeUncertain(sagittalAdvice(res, prof, kt, items, profileKey, rel, saddleUnc), items, rel);
  return { items, recommendations, reliability: rel, saddleUnc };
}

function sagittalAdvice(res, prof, kt, items, profileKey, rel, saddleUnc) {
  const get = (k) => items.find((i) => i.key === k);
  const out = [];
  const knee = get('kneeExt');
  const toe = res.metrics.toeDownBDC.mean;
  const sd = res.saddle;

  // 1. altezza sella
  if (knee.status === 'low' || knee.status === 'high') {
    const high = knee.status === 'low'; // poca flessione = sella alta
    let txt = high
      ? `Il ginocchio si estende troppo (${f1(knee.value)}° di flessione, obiettivo ${kt[0]}–${kt[1]}°): la sella è probabilmente troppo alta.`
      : `Il ginocchio resta troppo flesso (${f1(knee.value)}°, obiettivo ${kt[0]}–${kt[1]}°): la sella è probabilmente troppo bassa.`;
    if (sd && Number.isFinite(sd.deltaMm)) {
      txt += ` Modello a due segmenti: ${sd.deltaMm > 0 ? 'alzare' : 'abbassare'} di circa ${Math.abs(sd.deltaMm).toFixed(0)} mm lungo il piantone (intervallo utile ${rangeText(sd.rangeMm)}).`;
    }
    if (Number.isFinite(saddleUnc)) txt += ` Margine della stima: ±${saddleUnc.toFixed(0)} mm (${rel.label.toLowerCase()}).`;
    if (knee.certain) txt += ' Se la modifica supera 10 mm, fare prima 10 mm e ripetere la ripresa.';
    else txt += ` La differenza dal range è però più piccola dell'errore di misura (±${knee.err}°): non è certo che la sella vada modificata. ${rel.key === 'markers' ? 'Ripeti la ripresa per conferma' : 'Ripeti la ripresa con gli adesivi'} oppure prova una modifica di soli 3 mm e valuta le sensazioni.`;
    if (high && toe > 25 && rel.key === 'markers') txt += ` La punta del piede scende molto a ore 6 (${f0(toe)}°): tipica compensazione di una sella alta.`;
    out.push({ priority: 1, area: 'Altezza sella', level: knee.certain ? 'action' : 'consider', text: txt });
  } else if (knee.status === 'ok') {
    let txt = `Altezza sella nel range: flessione ${f1(knee.value)}° (obiettivo ${kt[0]}–${kt[1]}°).`;
    if (sd && Number.isFinite(sd.deltaMm) && Math.abs(sd.deltaMm) >= 3) txt += ` Per centrare il range: ${sd.deltaMm > 0 ? '+' : '−'}${Math.abs(sd.deltaMm).toFixed(0)} mm (facoltativo).`;
    if (!knee.certain) txt += ` Con il margine di errore della misura (±${knee.err}°${Number.isFinite(saddleUnc) ? `, ≈ ±${saddleUnc.toFixed(0)} mm di sella` : ''}) il valore potrebbe essere vicino al limite del range.`;
    out.push({ priority: 1, area: 'Altezza sella', level: 'ok', text: txt });
  }

  const kneeMax = get('kneeMax');
  if (kneeMax.status === 'high' && knee.status !== 'high') {
    out.push({ priority: 2, area: 'Pedivelle', level: 'consider', text: `Flessione massima elevata (${f0(kneeMax.value)}°) con estensione corretta: valutare pedivelle più corte (−5 mm), soprattutto con anca molto chiusa o dolore anteriore al ginocchio.` });
  }

  // 2. anca
  const hip = get('hipMin');
  if (hip.status === 'low') {
    const levers = profileKey === 'tt'
      ? 'alzare gli appoggi delle protesi, accorciare le pedivelle o avanzare la sella (nel rispetto del vincolo UCI di 5 cm dietro il movimento centrale)'
      : 'alzare il manubrio (spessori/attacco con più alzata), accorciare il reach o valutare pedivelle più corte';
    out.push({ priority: 2, area: 'Angolo anca', level: 'action', metric: 'hipMin', text: `Anca molto chiusa al punto morto superiore (${f0(hip.value)}°, riferimento ${prof.hipMin[0]}–${prof.hipMin[1]}°): limita potenza e respirazione. Leve: ${levers}.` });
  }

  // 3. busto
  const torso = get('torso');
  if (torso.status === 'high') {
    out.push({ priority: 3, area: 'Busto / anteriore', level: 'consider', text: `Busto più eretto del profilo (${f0(torso.value)}°, riferimento ${prof.torso[0]}–${prof.torso[1]}°). Per migliorare l'aerodinamica abbassare il manubrio o allungare l'attacco gradualmente (1 cm alla volta), se flessibilità e comfort lo consentono.` });
  } else if (torso.status === 'low') {
    out.push({ priority: 3, area: 'Busto / anteriore', level: 'consider', text: `Busto più basso del profilo (${f0(torso.value)}°). È accettabile solo se l'angolo dell'anca resta aperto e la posizione è sostenibile per la durata della gara; altrimenti alzare l'anteriore.` });
  }

  // 4. reach (spalla + gomito)
  const sh = get('shoulder'), el = get('elbowFlex');
  if (sh.status === 'high' || (el.status === 'low' && profileKey !== 'tt')) {
    out.push({ priority: 4, area: 'Reach', level: 'consider', text: `Reach probabilmente lungo: spalla ${f0(sh.value)}°, gomito flesso ${f0(el.value)}°. Valutare un attacco più corto (−10 mm) o leve ruotate più indietro; le braccia devono restare leggermente flesse.` });
  } else if (sh.status === 'low' || el.status === 'high') {
    out.push({ priority: 4, area: 'Reach', level: 'consider', text: `Abitacolo corto: spalla ${f0(sh.value)}°, gomito flesso ${f0(el.value)}°. Valutare un attacco più lungo (+10 mm)${profileKey === 'tt' ? ' o protesi/appoggi più avanzati (limiti UCI in base alla statura)' : ''}.` });
  }

  // 5. bacino
  const hv = get('hipVert');
  if (hv && hv.status === 'high') {
    out.push({ priority: 2, area: 'Stabilità bacino', level: 'action', metric: 'hipVert', text: `Il bacino oscilla di ${f0(hv.value)} mm per ciclo: possibile sella alta, sella non adatta o scarso controllo del core. Verificare anche la vista frontale.` });
  }

  // KOPS informativo
  const kops = get('kops');
  if (kops && Number.isFinite(kops.value)) {
    const classic = kops.value + 35; // stima della parte anteriore del ginocchio
    out.push({ priority: 5, area: 'Arretramento sella', level: 'info', text: `A ore 3 il centro del ginocchio è ${Math.abs(kops.value).toFixed(0)} mm ${kops.value >= 0 ? 'davanti' : 'dietro'} al perno del pedale (parte anteriore del ginocchio ≈ ${classic >= 0 ? '+' : '−'}${Math.abs(classic).toFixed(0)} mm). Il KOPS è solo un punto di partenza: scegliere l'arretramento in base all'equilibrio del peso sulle mani e all'angolo dell'anca. Se si sposta la sella in avanti/indietro, ricontrollare l'altezza.${rel.key !== 'markers' ? ` Senza adesivi questa distanza ha un margine di circa ±${rel.err.kopsMm} mm.` : ''}` });
  }

  out.sort((a, b) => a.priority - b.priority);
  return out;
}

function rangeText(r) {
  if (!r || !r.every(Number.isFinite)) return '–';
  const fmt = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(0)}`;
  return `${fmt(Math.min(...r))} / ${fmt(Math.max(...r))} mm`;
}

/** Valutazione della vista frontale. */
export function evaluateFrontal(res, rel = reliabilityOf(res)) {
  const u = res.unit;
  const travelRange = u === 'mm' ? [0, 25] : [0, 14];
  const devRange = u === 'mm' ? [-15, 15] : [-8, 8];
  const items = [];
  for (const [L, name] of [['l', 'sinistra'], ['r', 'destra']]) {
    const leg = res.legs[L];
    items.push({ key: `travel_${L}`, group: `Gamba ${name}`, label: `Escursione laterale ginocchio ${name}`, unit: u, value: leg.travel.mean, sd: leg.travel.sd, range: travelRange, evidence: EVID.ind, hint: 'Ampiezza del movimento laterale del ginocchio in un ciclo.' });
    items.push({ key: `dev_${L}`, group: `Gamba ${name}`, label: `Allineamento ginocchio in spinta ${name} (+ esterno, − interno)`, unit: u, value: leg.devPush.mean, sd: leg.devPush.sd, range: devRange, evidence: EVID.ind, hint: 'Distanza del ginocchio dalla linea anca–caviglia nella fase di spinta (ore 12 → 6).' });
    items.push({ key: `foot_${L}`, group: `Gamba ${name}`, label: `Piede rispetto al ginocchio ${name} (+ esterno)`, unit: u, value: leg.footVsKnee, sd: null, range: null, evidence: EVID.info, hint: 'Indica se l\'appoggio è più largo o più stretto della traiettoria del ginocchio.' });
  }
  items.push({ key: 'pelvis', group: 'Bacino', label: 'Oscillazione laterale del bacino', unit: '°', value: res.pelvis.range, sd: null, range: [0, 6], evidence: EVID.ind, hint: 'Ampiezza (5°–95° percentile) dell\'inclinazione della linea delle anche.' });
  items.push({ key: 'pelvisMean', group: 'Bacino', label: 'Inclinazione media del bacino (+ anca sinistra più bassa)', unit: '°', value: res.pelvis.mean, sd: null, range: [-3, 3], evidence: EVID.ind, hint: 'Inclinazione costante = possibile dismetria, sella ruotata o seduta asimmetrica.' });
  items.push({ key: 'shoulders', group: 'Bacino', label: 'Oscillazione delle spalle', unit: '°', value: res.shoulders.range, sd: null, range: [0, 8], evidence: EVID.ind, hint: 'Spalle che rollano molto = reach eccessivo, sella alta o sforzo di stabilizzazione.' });
  if (res.asymmetry.travel != null) items.push({ key: 'asym', group: 'Bacino', label: 'Asimmetria escursione ginocchia', unit: '%', value: res.asymmetry.travel, sd: null, range: [0, 35], evidence: EVID.ind, hint: 'Differenza percentuale tra destra e sinistra.' });
  applyCertainty(items, rel);

  const rec = [];
  for (const [L, name] of [['l', 'sinistro'], ['r', 'destro']]) {
    const dev = items.find((i) => i.key === `dev_${L}`), tr = items.find((i) => i.key === `travel_${L}`);
    if (dev.status === 'low') rec.push({ priority: 1, area: `Ginocchio ${name}`, level: 'action', metric: `dev_${L}`, text: `Il ginocchio ${name} cade verso l'interno in spinta (${f1(dev.value)} ${u}): valgismo dinamico. Valutare plantare con supporto dell'arco, cuneo varo sotto la tacchetta, tacchetta spostata verso l'esterno della scarpa (piede più vicino alla bici) solo dopo aver verificato l'appoggio.` });
    if (dev.status === 'high') rec.push({ priority: 1, area: `Ginocchio ${name}`, level: 'action', metric: `dev_${L}`, text: `Il ginocchio ${name} lavora verso l'esterno (${f1(dev.value)} ${u}). Valutare un appoggio più largo (spessore pedale o tacchetta verso l'interno della scarpa) o un cuneo valgo; controllare anche che la sella non sia bassa.` });
    if (tr.status === 'high') rec.push({ priority: 2, area: `Ginocchio ${name}`, level: 'consider', text: `Escursione laterale del ginocchio ${name} elevata (${f1(tr.value)} ${u}): controllare il gioco (float) e la rotazione della tacchetta, l'altezza sella e la stabilità del piede nella scarpa.` });
  }
  const pel = items.find((i) => i.key === 'pelvis');
  if (pel.status === 'high') rec.push({ priority: 1, area: 'Bacino', level: 'action', metric: 'pelvis', text: `Il bacino oscilla di ${f1(pel.value)}°: tipico di sella alta o di una sella che non sostiene bene le ossa ischiatiche. Ricontrollare l'altezza sella in vista laterale.` });
  const pm = items.find((i) => i.key === 'pelvisMean');
  if (pm.status !== 'ok' && pm.status !== 'na') rec.push({ priority: 2, area: 'Bacino', level: 'consider', text: `Il bacino resta inclinato in media di ${f1(pm.value)}° (anca ${pm.value > 0 ? 'sinistra' : 'destra'} più bassa): verificare dismetrie degli arti inferiori (spessore sotto la tacchetta della gamba corta), posizione e rotazione della sella. Controllare che la telecamera sia in bolla.` });
  const as = items.find((i) => i.key === 'asym');
  if (as && as.status === 'high') rec.push({ priority: 2, area: 'Simmetria', level: 'consider', text: `Le due ginocchia si muovono in modo diverso (${f0(as.value)}% di differenza): verificare tacchette, plantari ed eventuali dismetrie.` });
  if (!rec.length) rec.push({ priority: 5, area: 'Vista frontale', level: 'ok', text: 'Tracking delle ginocchia e stabilità del bacino nei range indicativi.' });
  rec.sort((a, b) => a.priority - b.priority);
  return { items, recommendations: downgradeUncertain(rec, items, rel), reliability: rel };
}

/** Calcolatore antropometrico (punti di partenza statici). */
export function startingPoints({ inseamMm, trochMm, heightMm, crankMm = 172.5 }) {
  const r = {};
  if (inseamMm) {
    r.lemond = 0.883 * inseamMm; // centro MC → sommità sella
    r.hamley = 1.09 * inseamMm - crankMm; // 109% pedale→sella convertito in MC→sella
  }
  if (trochMm) {
    // Holliday & Swart 2021: (altezza sella + pedivella) = 95–99% lunghezza trocanterica
    r.holliday = [0.95 * trochMm - crankMm, 0.99 * trochMm - crankMm];
    r.hollidayMean = 0.971 * trochMm - crankMm;
  }
  const sh = r.hollidayMean || r.lemond;
  if (sh) {
    r.setback = [0.08 * sh, 0.126 * sh]; // 10,3 ± 2,3 % altezza sella
    r.drop = [0.094 * sh, 0.166 * sh]; // 13,0 ± 3,6 %
  }
  if (heightMm) r.reach = [0.347 * heightMm, 0.371 * heightMm]; // 35,9 ± 1,2 % statura
  return r;
}
