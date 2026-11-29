// Sessioni salvate sul telefono (IndexedDB), confronto prima/dopo e report PDF.
// Tutto resta sul dispositivo: nessun dato viene caricato online.

const DB = 'bikemotion', STORE = 'sessions', LEGACY = 'bikemotion_mobile_sessions_v1';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function tx(mode, fn) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(out?.result ?? out);
    t.onerror = () => reject(t.error);
  }));
}

/** Riduce un risultato di analisi a ciò che serve per i grafici del report. */
function compactResult(r) {
  if (!r) return null;
  if (r.view === 'front') {
    const thin = (pts) => pts.filter((_, i) => i % 2 === 0).map((p) => (p ? { x: +p.x.toFixed(1), y: +p.y.toFixed(1) } : null));
    return { view: 'front', unit: r.unit, legs: { l: { path: thin(r.legs.l.path) }, r: { path: thin(r.legs.r.path) } } };
  }
  return { view: 'side', curves: { kneeFlex: r.curves.kneeFlex } };
}

/** Report completo da salvare: metriche, avvisi, affidabilità, immagini chiave e curve. */
export function storableReport(rep) {
  return {
    ...rep,
    views: Object.fromEntries(Object.entries(rep.views).map(([k, v]) => [k, {
      items: v.items, warnings: v.warnings, reliability: v.reliability, snaps: v.snaps || [], result: compactResult(v.result),
    }])),
  };
}

let migrated = false;
async function migrateLegacy() {
  if (migrated) return;
  migrated = true;
  let old = [];
  try { old = JSON.parse(localStorage.getItem(LEGACY) || '[]'); } catch { /* niente */ }
  if (!old.length) return;
  await tx('readwrite', (st) => old.forEach((s) => st.put(s)));
  localStorage.removeItem(LEGACY);
}

export async function listSessions() {
  try {
    await migrateLegacy();
    const all = await tx('readonly', (st) => st.getAll());
    return (all || []).sort((a, b) => b.date - a.date);
  } catch {
    try { return JSON.parse(localStorage.getItem(LEGACY) || '[]'); } catch { return []; }
  }
}
export async function saveSession(rep) {
  const s = { id: Date.now().toString(36), ...storableReport(rep) };
  await tx('readwrite', (st) => st.put(s));
  return s;
}
export function deleteSession(id) { return tx('readwrite', (st) => st.delete(id)); }

// ------------------------------------------------------------------ confronto
const COMPARE = [
  { view: 'side_right', key: 'kneeExt', label: 'Ginocchio in estensione DX' },
  { view: 'side_left', key: 'kneeExt', label: 'Ginocchio in estensione SX' },
  { view: 'side_right', key: 'kneeMax', label: 'Ginocchio più flesso DX' },
  { view: 'side_right', key: 'hipMin', label: 'Anca chiusa DX' },
  { view: 'side_right', key: 'torso', label: 'Busto DX' },
  { view: 'side_right', key: 'elbowFlex', label: 'Gomito DX' },
  { view: 'side_right', key: 'hipVert', label: 'Oscillazione bacino DX' },
  { view: 'front', key: 'dev_l', label: 'Ginocchio sx in spinta' },
  { view: 'front', key: 'dev_r', label: 'Ginocchio dx in spinta' },
  { view: 'front', key: 'travel_l', label: 'Escursione ginocchio sx' },
  { view: 'front', key: 'travel_r', label: 'Escursione ginocchio dx' },
  { view: 'front', key: 'pelvis', label: 'Oscillazione bacino' },
];

/**
 * Confronta due sessioni (a = prima, b = dopo). Un cambiamento è "reale" solo se supera
 * l'incertezza combinata delle due misure (√(e₁² + e₂²)): sotto quella soglia può essere solo rumore.
 */
export function compareSessions(a, b) {
  const rows = [];
  for (const c of COMPARE) {
    const ia = a.views?.[c.view]?.items?.find((i) => i.key === c.key);
    const ib = b.views?.[c.view]?.items?.find((i) => i.key === c.key);
    if (!ia || !ib || !Number.isFinite(ia.value) || !Number.isFinite(ib.value) || ia.unit !== ib.unit) continue;
    const delta = ib.value - ia.value;
    const thr = Number.isFinite(ia.err) && Number.isFinite(ib.err) ? Math.hypot(ia.err, ib.err) : null;
    rows.push({ ...c, unit: ib.unit, a: ia.value, b: ib.value, delta, thr, real: thr == null ? null : Math.abs(delta) > thr, range: ib.range, statusA: ia.status, statusB: ib.status });
  }
  const sv = (x) => (Number.isFinite(x?.move) ? x.move : x?.suggested);
  const sa = sv(a.saddle), sb = sv(b.saddle);
  const saddle = Number.isFinite(sa) && Number.isFinite(sb) ? { a: sa, b: sb } : null;
  return { rows, saddle };
}

// ------------------------------------------------------------------ PDF
const JSPDF = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
function loadJsPdf() {
  if (window.jspdf) return Promise.resolve(window.jspdf);
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = JSPDF; s.onload = () => resolve(window.jspdf); s.onerror = () => reject(new Error('libreria PDF non disponibile (serve la rete al primo uso)'));
    document.head.appendChild(s);
  });
}
// i font standard del PDF coprono solo l'alfabeto latino di base: sostituisco i simboli tipografici
const pdfText = (s) => String(s ?? '').replace(/−/g, '-').replace(/[–—]/g, '-').replace(/[→]/g, '->').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/…/g, '...').replace(/≈\s?/g, 'circa ').replace(/[✓]/g, 'OK').replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '');

/**
 * Crea il PDF del report. charts: { [viewKey]: dataURL JPEG del grafico }.
 * Ritorna un Blob application/pdf.
 */
export async function buildPdf(rep, { profileLabel, tag, charts = {} }) {
  const { jsPDF } = await loadJsPdf();
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const W = 210, M = 15, CW = W - 2 * M;
  let y = M;
  const need = (h) => { if (y + h > 297 - M) { doc.addPage(); y = M; } };
  const para = (txt, { size = 10, style = 'normal', color = [30, 34, 42], gap = 1.5 } = {}) => {
    doc.setFont('helvetica', style); doc.setFontSize(size); doc.setTextColor(...color);
    const lines = doc.splitTextToSize(pdfText(txt), CW);
    const lh = size * 0.42;
    for (const ln of lines) { need(lh); doc.text(ln, M, y + lh * 0.8); y += lh; }
    y += gap;
  };
  const sg = (v) => `${v > 0 ? '+' : v < 0 ? '-' : ''}${Math.abs(v).toFixed(0)}`;
  const f = (v, d = 0) => (Number.isFinite(v) ? v.toFixed(d) : '-');

  // intestazione
  doc.setFillColor(15, 143, 128); doc.rect(0, 0, W, 4, 'F');
  y = 12;
  para('BikeMotion Fit - report di messa in sella', { size: 16, style: 'bold', gap: 1 });
  para(`${new Date(rep.date).toLocaleString('it-IT')} · ${profileLabel} · intensità ${rep.intensity === 'low' ? 'bassa' : 'alta'} · pedivella ${rep.crank} mm`, { size: 9, color: [90, 96, 110], gap: 4 });

  // sella
  const s = rep.saddle;
  if (s && Number.isFinite(s.suggested)) {
    const inRange = s.common && s.common[0] <= 0 && s.common[1] >= 0;
    para('Altezza sella', { size: 12, style: 'bold', gap: 0.5 });
    const mv = Number.isFinite(s.move) ? s.move : s.suggested;
    para(inRange
      ? `Corretta per entrambe le gambe.${mv ? ` Per centrarla: ${sg(mv)} mm.` : ''}`
      : mv ? `${s.certain === false ? 'Probabilmente da ' : ''}${mv > 0 ? (s.certain === false ? 'alzare' : 'Alzare') : (s.certain === false ? 'abbassare' : 'Abbassare')} di ${Math.abs(mv).toFixed(0)} mm${Math.abs(mv) > 10 ? ' (prima 10 mm, poi rifare le riprese)' : ''}${s.unc ? ` (margine ±${s.unc.toFixed(0)} mm)` : ''}.` : 'Da verificare con gli adesivi.', { gap: 0.5 });
    para(Object.entries(rep.knee || {}).map(([k, v]) => `${tag[k]}: ginocchio ${f(v, 1)}°${Number.isFinite(s.perSide?.[k]) ? `, ${sg(s.perSide[k])} mm` : ''}`).join(' · '), { size: 9, color: [90, 96, 110], gap: 4 });
  }

  // affidabilità
  const rels = Object.entries(rep.views).filter(([, v]) => v.reliability);
  if (rels.length) {
    para('Affidabilità delle misure', { size: 12, style: 'bold', gap: 0.5 });
    for (const [k, v] of rels) para(`${tag[k]}: ${v.reliability.label}${v.reliability.coverage ? `, adesivi visti ${Math.round(v.reliability.coverage * 100)}%` : ''}, ginocchio ±${v.reliability.kneeErr}°`, { size: 9, gap: 0.3 });
    y += 3;
  }

  // azioni
  para('Cosa fare', { size: 12, style: 'bold', gap: 1 });
  const lvl = { action: 'DA FARE', consider: 'DA VALUTARE', info: 'INFO', ok: 'OK' };
  rep.actions.forEach((a, i) => para(`${i + 1}. [${lvl[a.level] || a.level}] ${a.area}${a.views?.length ? ` (${a.views.join(', ')})` : ''}: ${a.text}`, { size: 9.5, gap: 1.6 }));
  para('Modifica una cosa alla volta, a piccoli passi, e rifai le riprese per verificare. In caso di dolore rivolgiti a un bike fitter o a un professionista sanitario.', { size: 8.5, color: [90, 96, 110], gap: 4 });

  // dettaglio per ripresa
  for (const [k, v] of Object.entries(rep.views)) {
    need(30);
    doc.setDrawColor(210, 214, 222); doc.line(M, y, W - M, y); y += 4;
    para(tag[k], { size: 13, style: 'bold', gap: 1.5 });
    for (const w of (v.warnings || []).filter((x) => x.level === 'warn')) para(`Attenzione: ${w.text}`, { size: 9, color: [160, 90, 0], gap: 1 });
    if (charts[k]) {
      const h = CW * 0.42;
      need(h + 2);
      doc.addImage(charts[k], 'JPEG', M, y, CW, h); y += h + 3;
    }
    // tabella metriche
    doc.setFontSize(9);
    for (const it of v.items) {
      need(5.2);
      const val = `${f(it.value, it.unit === 'mm' || it.unit === 'rpm' ? 0 : 1)} ${it.unit}`;
      const st = it.status === 'ok' ? 'ok' : it.status === 'low' ? 'basso' : it.status === 'high' ? 'alto' : '';
      const extra = `${it.range ? `obiettivo ${it.range[0]}-${it.range[1]}` : ''}${it.err != null ? `  ±${it.err}` : ''}`;
      doc.setFont('helvetica', 'normal'); doc.setTextColor(30, 34, 42);
      doc.text(doc.splitTextToSize(pdfText(it.label), 92)[0], M, y + 3.5);
      doc.setFont('helvetica', 'bold'); doc.text(pdfText(val), M + 96, y + 3.5);
      doc.setFont('helvetica', 'normal'); doc.setTextColor(90, 96, 110); doc.text(pdfText(extra), M + 120, y + 3.5);
      if (st) {
        doc.setTextColor(...(st === 'ok' ? [20, 130, 70] : it.certain === false ? [170, 120, 0] : [190, 60, 40]));
        doc.text(pdfText(st + (it.certain === false && st !== 'ok' ? ' (incerto)' : '')), M + 160, y + 3.5);
      }
      y += 5.2;
    }
    y += 3;
    // immagini chiave
    const snaps = v.snaps || [];
    const iw = (CW - 6) / 2;
    for (let i = 0; i < snaps.length; i += 2) {
      const ih = iw * 0.5625;
      need(ih + 8);
      for (let j = 0; j < 2 && i + j < snaps.length; j++) {
        const sn = snaps[i + j];
        try { doc.addImage(sn.src, 'JPEG', M + j * (iw + 6), y, iw, ih); } catch { /* immagine non valida */ }
        doc.setFontSize(8); doc.setTextColor(90, 96, 110); doc.text(pdfText(sn.caption), M + j * (iw + 6), y + ih + 4);
      }
      y += ih + 8;
    }
  }
  const n = doc.getNumberOfPages();
  for (let p = 1; p <= n; p++) {
    doc.setPage(p); doc.setFontSize(7.5); doc.setTextColor(140, 146, 158);
    doc.text(pdfText(`BikeMotion Fit · analisi video 2D, indicazioni da verificare · pagina ${p}/${n}`), M, 297 - 7);
  }
  return doc.output('blob');
}
