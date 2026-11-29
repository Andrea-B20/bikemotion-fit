// Affidabilità delle misure con e senza adesivi sui punti anatomici.
//
// Incertezze tipiche (errore della singola misura rispetto a un riferimento con marker / 3D):
// - Video 2D con marker sui reperi ossei: ginocchio sottostimato di ~2–3° rispetto al 3D,
//   correlazioni 0,92–0,96 per anca, ginocchio e caviglia (studi su pedalata 2D vs 3D).
// - Stima della posa senza marker (MediaPipe) in ciclismo: errori tipici 3–9° su anca, ginocchio
//   e caviglia rispetto ai marker; piede e caviglia poco affidabili (Sport Sciences for Health 2024).
//   OpenPose: 4–8° su anca e ginocchio, 15–22° sulla caviglia.
// - Sensibilità della sella: vicino al range ottimale 1° di ginocchio ≈ 2–2,6 mm di sella
//   (modello a due segmenti, coscia 400–480 mm).
// I valori sotto sono stime prudenti al centro di questi intervalli.

export const RELIABILITY = {
  markers: {
    key: 'markers', label: 'Con adesivi', level: 'alta',
    err: { knee: 3, hip: 4, ankle: 5, torso: 3, shoulder: 5, elbow: 4, kopsMm: 10, hipVertMm: 5, frontMm: 6, frontPct: 3, pelvis: 1.5 },
    summary: 'Punti agganciati agli adesivi sui reperi ossei: ginocchio ±2–3°, altezza sella ±5–8 mm.',
  },
  partial: {
    key: 'partial', label: 'Adesivi visti in parte', level: 'media-alta',
    err: { knee: 5, hip: 6, ankle: 10, torso: 4, shoulder: 6, elbow: 5, kopsMm: 18, hipVertMm: 8, frontMm: 10, frontPct: 5, pelvis: 2.5 },
    summary: 'Gli adesivi sono stati trovati solo in parte dei fotogrammi: precisione intermedia.',
  },
  markerless: {
    key: 'markerless', label: 'Senza adesivi', level: 'media',
    err: { knee: 7, hip: 8, ankle: 15, torso: 5, shoulder: 8, elbow: 7, kopsMm: 25, hipVertMm: 10, frontMm: 15, frontPct: 8, pelvis: 3 },
    summary: 'Punti stimati solo dall\'intelligenza artificiale: ginocchio ±5–9°, altezza sella ±12–20 mm; caviglia e piede poco affidabili.',
  },
};

/** Quale incertezza usare per ciascuna metrica. */
export const METRIC_ERR = {
  kneeExt: 'knee', kneeBDC: 'knee', kneeMax: 'knee', hipMin: 'hip', torso: 'torso', shoulder: 'shoulder',
  elbowFlex: 'elbow', ankleROM: 'ankle', toeDownBDC: 'ankle', kops: 'kopsMm', hipVert: 'hipVertMm',
  pelvis: 'pelvis', pelvisMean: 'pelvis', shoulders: 'pelvis',
};

/** Profilo di affidabilità di un risultato in base agli adesivi effettivamente trovati. */
export function reliabilityOf(result) {
  const c = result?.markerCoverage ?? 0;
  const base = c >= 0.6 ? RELIABILITY.markers : c >= 0.25 ? RELIABILITY.partial : RELIABILITY.markerless;
  // ripresa di sbieco o mossa: margini di errore di un livello più larghi (gli angoli fuori piano e il mosso
  // non si correggono del tutto); la modalità (key) resta quella delle riprese
  const issues = [];
  if (result?.quality?.yawBad) issues.push('ripresa di sbieco');
  if (result?.quality?.blurBad) issues.push('immagine mossa');
  if (!issues.length) return { ...base, coverage: c, issues };
  const p = base.key === 'markers' ? RELIABILITY.partial : RELIABILITY.markerless;
  return {
    ...base, level: p.level, err: p.err, coverage: c, issues,
    label: `${base.label} · ${issues.join(', ')}`,
    summary: `${issues.join(' e ').replace(/^./, (x) => x.toUpperCase())}: i margini di errore sono più ampi del normale. Rifai la ripresa per avere la precisione piena.`,
  };
}

/** Incertezza di una metrica (stessa unità della metrica). */
export function errFor(rel, key, unit) {
  if (!rel) return null;
  if (key.startsWith('travel_') || key.startsWith('dev_')) return unit === 'mm' ? rel.err.frontMm : rel.err.frontPct;
  const k = METRIC_ERR[key];
  return k ? rel.err[k] : null;
}

/** Testo comparativo mostrato nella scelta della modalità. */
export const MODE_INFO = {
  markers: {
    title: 'Con adesivi',
    badge: 'Consigliato',
    points: [
      'Ginocchio ±2–3°: altezza sella stimata entro ±5–8 mm.',
      'Anca, busto e caviglia misurati sui reperi ossei usati dai fitter.',
      'Serve qualche minuto per applicare 7 adesivi per lato (+6 davanti).',
    ],
  },
  markerless: {
    title: 'Senza adesivi',
    badge: 'Più rapido',
    points: [
      'Ginocchio ±5–9°: altezza sella stimata entro ±12–20 mm.',
      'Riconosce con sicurezza solo gli errori grandi (sella sbagliata di oltre ~1,5–2 cm).',
      'Caviglia, piede e distanza ginocchio–pedale poco affidabili.',
      'Utile per un primo controllo e per confronti prima/dopo nelle stesse condizioni.',
    ],
  },
};
