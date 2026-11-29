// Interfaccia dell'app: caricamento video/webcam, elaborazione, revisione e report.
import { initPose, detect, resetTracking } from './pose.js';
import { analyzeSagittal, analyzeFrontal } from './analysis.js';
import { evaluateSagittal, evaluateFrontal, PROFILES, KNEE_TARGET, startingPoints } from './recommendations.js';
import { drawRawPose, drawSagittal, drawFrontal, lineChart, pathChart, liveAngles, COLORS } from './draw.js';

const $ = (id) => document.getElementById(id);
const els = {
  file: $('file'), drop: $('drop'), video: $('video'), overlay: $('overlay'), viewer: $('viewer'), empty: $('viewer-empty'),
  analyze: $('analyze-btn'), status: $('status'), progress: $('progress'), meta: $('video-meta'),
  profile: $('profile'), intensity: $('intensity'), side: $('side'), crank: $('crank'), seatTube: $('seat-tube'),
  model: $('model'), sampleFps: $('sample-fps'), tStart: $('t-start'), tEnd: $('t-end'),
  transport: $('transport'), events: $('events'), scrub: $('scrub'), frameInfo: $('frame-info'), play: $('play-btn'), rate: $('rate'),
  results: $('results'), recs: $('recs'), metrics: $('metrics'), charts: $('charts'), warnings: $('warnings'), chips: $('summary-chips'),
  saddleBox: $('saddle-box'), bodyTable: $('body-table'), snapshots: $('snapshots'), compare: $('compare'),
  camStart: $('cam-start'), camStop: $('cam-stop'), camControls: $('cam-controls'), recBtn: $('rec-btn'), recSeconds: $('rec-seconds'),
  live: $('live'), recBadge: $('rec-badge'), calibBtn: $('calib-btn'), calibMm: $('calib-mm'), calibStatus: $('calib-status'),
  calibClear: $('calib-clear'), calibHint: $('calib-hint'), calibCancel: $('calib-cancel'),
};
const octx = els.overlay.getContext('2d');

const state = {
  view: 'side', frames: null, result: null, evaluation: null, frameIdx: 0,
  busy: false, abort: false, stream: null, recorder: null, liveRaf: null,
  calibrating: false, calibPts: [], calibPx: null, mmPerPx: null, ref: null, videoName: '',
};

// ------------------------------------------------------------------ init
if (location.hash === '#debug') window.__bmf = { state, runAnalysis, generateSnapshots, showFrame };
for (const [k, p] of Object.entries(PROFILES)) els.profile.add(new Option(p.label, k));
els.profile.value = 'road_race';
els.seatTube.value = PROFILES.road_race.seatTube;
renderRangesTable();
refreshSessions();

document.querySelectorAll('.tab-btn').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.tab-btn').forEach((x) => x.classList.toggle('active', x === b));
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === 'tab-' + b.dataset.tab));
}));

document.querySelectorAll('#view-seg button').forEach((b) => b.addEventListener('click', () => {
  state.view = b.dataset.view;
  document.querySelectorAll('#view-seg button').forEach((x) => x.classList.toggle('active', x === b));
  document.querySelectorAll('.side-only').forEach((e) => (e.hidden = state.view !== 'side'));
  document.querySelectorAll('.front-only').forEach((e) => (e.hidden = state.view !== 'front'));
  reanalyze();
}));

els.profile.addEventListener('change', () => { els.seatTube.value = PROFILES[els.profile.value].seatTube; reanalyze(); });
for (const el of [els.intensity, els.side, els.crank, els.seatTube]) el.addEventListener('change', reanalyze);

function setStatus(t) { els.status.textContent = t; }
function setProgress(p) {
  els.progress.hidden = p == null;
  if (p != null) els.progress.firstElementChild.style.width = `${Math.round(p * 100)}%`;
}

// ------------------------------------------------------------------ caricamento video
els.file.addEventListener('change', () => els.file.files[0] && loadFile(els.file.files[0]));
['dragenter', 'dragover'].forEach((ev) => els.drop.addEventListener(ev, (e) => { e.preventDefault(); els.drop.classList.add('over'); }));
['dragleave', 'drop'].forEach((ev) => els.drop.addEventListener(ev, (e) => { e.preventDefault(); els.drop.classList.remove('over'); }));
els.drop.addEventListener('drop', (e) => { const f = e.dataTransfer.files[0]; if (f && f.type.startsWith('video')) loadFile(f); });

function loadFile(file) {
  stopCamera();
  state.videoName = file.name;
  loadVideoSrc(URL.createObjectURL(file));
}

async function loadVideoSrc(src) {
  const v = els.video;
  v.srcObject = null;
  v.src = src;
  clearResults();
  await once(v, 'loadedmetadata');
  await fixDuration(v);
  sizeViewer(v.videoWidth, v.videoHeight);
  els.empty.hidden = true;
  v.currentTime = 0;
  els.meta.textContent = `${state.videoName || 'Video'} · ${v.videoWidth}×${v.videoHeight} · ${v.duration.toFixed(1)} s`;
  els.tEnd.placeholder = v.duration.toFixed(1);
  els.analyze.disabled = false;
  setStatus('Video pronto. Controlla le impostazioni e avvia l\'analisi.');
  if (v.duration > 45) setStatus('Video lungo: imposta inizio/fine (opzioni avanzate) su 20–30 s di pedalata stabile per un\'analisi più rapida.');
}

function sizeViewer(w, h) {
  els.overlay.width = w; els.overlay.height = h;
  els.viewer.style.aspectRatio = `${w} / ${h}`;
  const maxH = window.innerHeight - 190;
  els.viewer.style.maxWidth = `${(maxH * w) / h}px`;
}

function once(el, ev) { return new Promise((r) => el.addEventListener(ev, r, { once: true })); }

/** I video registrati con MediaRecorder (webm) possono avere durata Infinity: la si forza. */
async function fixDuration(v) {
  if (Number.isFinite(v.duration)) return;
  v.currentTime = 1e7;
  await once(v, 'durationchange');
  v.currentTime = 0;
  await once(v, 'seeked');
}

function seekTo(t) {
  const v = els.video;
  return new Promise((resolve) => {
    if (Math.abs(v.currentTime - t) < 1e-4 && v.readyState >= 2) return resolve();
    const done = () => { v.removeEventListener('seeked', done); resolve(); };
    v.addEventListener('seeked', done);
    v.currentTime = t;
  });
}

// ------------------------------------------------------------------ elaborazione
els.analyze.addEventListener('click', async () => {
  if (state.busy) { state.abort = true; return; }
  try { await processVideo(); }
  catch (e) { console.error(e); setStatus('Errore: ' + e.message); }
  finally { state.busy = false; els.analyze.textContent = 'Analizza la pedalata'; setProgress(null); }
});

async function processVideo() {
  const v = els.video;
  if (!v.src) return;
  state.busy = true; state.abort = false;
  els.analyze.textContent = 'Interrompi';
  stopPlayback();
  setProgress(0);
  await initPose(els.model.value, setStatus);
  resetTracking();
  const fps = +els.sampleFps.value;
  const start = Math.max(0, +els.tStart.value || 0);
  const end = Math.min(v.duration, +els.tEnd.value || v.duration);
  const total = Math.max(1, Math.floor((end - start) * fps));
  const frames = [];
  const t0 = performance.now();
  for (let k = 0; k <= total; k++) {
    if (state.abort) break;
    const t = start + k / fps;
    if (t > end) break;
    await seekTo(t);
    const lm = detect(v, v.videoWidth, v.videoHeight, (t - start) * 1000);
    frames.push({ t, lm });
    if (k % 2 === 0) drawRawPose(octx, lm);
    if (k % 5 === 0) {
      setProgress(k / total);
      const el = (performance.now() - t0) / 1000;
      const eta = (el / (k + 1)) * (total - k);
      setStatus(`Analisi fotogrammi ${k}/${total} · circa ${Math.ceil(eta)} s rimanenti`);
    }
  }
  if (frames.length < 30) { setStatus('Troppi pochi fotogrammi analizzati.'); return; }
  state.frames = frames;
  setStatus(`${frames.length} fotogrammi analizzati in ${((performance.now() - t0) / 1000).toFixed(0)} s.`);
  runAnalysis();
  generateSnapshots();
}

function currentOpts() {
  const prof = PROFILES[els.profile.value];
  return {
    side: els.side.value, crankLengthMm: +els.crank.value || 172.5, seatTubeDeg: +els.seatTube.value || prof.seatTube,
    kneeTarget: KNEE_TARGET[els.intensity.value], mmPerPx: state.mmPerPx,
  };
}

function reanalyze() {
  if (!state.frames || state.busy) return;
  runAnalysis();
  generateSnapshots();
}

function runAnalysis() {
  const opts = currentOpts();
  if (state.view === 'side') {
    state.result = analyzeSagittal(state.frames, opts);
    state.evaluation = evaluateSagittal(state.result, els.profile.value, els.intensity.value);
  } else {
    state.result = analyzeFrontal(state.frames, opts);
    state.evaluation = evaluateFrontal(state.result);
  }
  els.scrub.max = state.frames.length - 1;
  els.transport.hidden = false;
  els.events.hidden = state.view !== 'side';
  for (const b of els.events.querySelectorAll('button')) b.disabled = state.result.events?.[b.dataset.ev] == null;
  const start = state.view === 'side' ? state.result.events.maxExt ?? 0 : 0;
  showFrame(start);
  renderResults();
}

// ------------------------------------------------------------------ revisione fotogrammi
let seeking = false, pendingFrame = null;
async function showFrame(i) {
  if (!state.frames) return;
  i = Math.max(0, Math.min(state.frames.length - 1, Math.round(i)));
  state.frameIdx = i;
  els.scrub.value = i;
  if (seeking) { pendingFrame = i; return; }
  seeking = true;
  await seekTo(state.frames[i].t);
  seeking = false;
  drawOverlay(i);
  if (pendingFrame != null) { const p = pendingFrame; pendingFrame = null; showFrame(p); }
}

function drawOverlay(i) {
  const r = state.result;
  if (!r) return;
  const st = Object.fromEntries((state.evaluation?.items || []).map((it) => [it.key, it.status]));
  if (r.view === 'side') drawSagittal(octx, r, i, st); else drawFrontal(octx, r, i);
  if (state.calibPts.length) drawCalib();
  const f = state.frames[i];
  const crank = r.view === 'side' && r.series.crank[i] != null ? ` · pedivella ${r.series.crank[i].toFixed(0)}°` : '';
  els.frameInfo.textContent = `${f.t.toFixed(2)} s · fotogramma ${i + 1}/${state.frames.length}${crank}`;
}

els.scrub.addEventListener('input', () => { stopPlayback(); showFrame(+els.scrub.value); });
els.events.addEventListener('click', (e) => {
  const ev = e.target.dataset?.ev;
  if (ev && state.result?.events?.[ev] != null) { stopPlayback(); showFrame(state.result.events[ev]); }
});
document.addEventListener('keydown', (e) => {
  if (!state.frames || ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
  if (e.key === 'ArrowRight') { stopPlayback(); showFrame(state.frameIdx + 1); }
  if (e.key === 'ArrowLeft') { stopPlayback(); showFrame(state.frameIdx - 1); }
  if (e.key === ' ') { e.preventDefault(); togglePlay(); }
});

let playRaf = null;
els.play.addEventListener('click', togglePlay);
els.rate.addEventListener('change', () => { els.video.playbackRate = +els.rate.value; });
function togglePlay() { if (playRaf) stopPlayback(); else startPlayback(); }
function startPlayback() {
  if (!state.frames) return;
  const v = els.video;
  const f = state.frames;
  if (state.frameIdx >= f.length - 1) state.frameIdx = 0;
  v.currentTime = f[state.frameIdx].t;
  v.playbackRate = +els.rate.value;
  v.play();
  els.play.textContent = '❚❚';
  const t0 = f[0].t, dt = f.length > 1 ? f[1].t - f[0].t : 1 / 30;
  const loop = () => {
    const i = Math.round((v.currentTime - t0) / dt);
    if (i >= f.length - 1 || v.ended) { stopPlayback(); return; }
    if (i >= 0) { state.frameIdx = i; els.scrub.value = i; drawOverlay(i); }
    playRaf = requestAnimationFrame(loop);
  };
  playRaf = requestAnimationFrame(loop);
}
function stopPlayback() {
  if (playRaf) cancelAnimationFrame(playRaf);
  playRaf = null;
  if (!state.stream) els.video.pause();
  els.play.textContent = '▶';
}

// ------------------------------------------------------------------ webcam
els.camStart.addEventListener('click', startCamera);
els.camStop.addEventListener('click', stopCamera);
els.recBtn.addEventListener('click', recordClip);

async function startCamera() {
  try {
    state.stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60 } }, audio: false });
  } catch (e) { setStatus('Webcam non disponibile: ' + e.message); return; }
  clearResults();
  const v = els.video;
  v.src = ''; v.srcObject = state.stream;
  await v.play();
  sizeViewer(v.videoWidth, v.videoHeight);
  els.empty.hidden = true; els.live.hidden = false;
  els.camStart.hidden = true; els.camStop.hidden = false; els.camControls.hidden = false;
  els.analyze.disabled = true;
  const s = state.stream.getVideoTracks()[0].getSettings();
  els.meta.textContent = `Webcam · ${s.width}×${s.height} · ${s.frameRate?.toFixed?.(0) ?? '?'} fps`;
  setStatus('Anteprima live: posiziona il ciclista, poi registra una clip da analizzare.');
  await initPose(els.model.value, setStatus);
  resetTracking();
  const loop = () => {
    if (!state.stream) return;
    if (v.readyState >= 2) {
      const lm = detect(v, v.videoWidth, v.videoHeight, performance.now());
      drawRawPose(octx, lm);
      const a = liveAngles(lm);
      els.live.innerHTML = a ? `Ginocchio <b>${a.knee.toFixed(0)}°</b> · Anca <b>${a.hip.toFixed(0)}°</b> <span style="color:#8b93a3">(${a.side === 'left' ? 'sx' : 'dx'})</span>` : 'Nessun ciclista rilevato';
    }
    state.liveRaf = requestAnimationFrame(loop);
  };
  loop();
}

function stopCamera() {
  if (!state.stream) return;
  cancelAnimationFrame(state.liveRaf);
  state.stream.getTracks().forEach((t) => t.stop());
  state.stream = null;
  els.video.srcObject = null;
  els.live.hidden = true; els.recBadge.hidden = true;
  els.camStart.hidden = false; els.camStop.hidden = true; els.camControls.hidden = true;
  octx.clearRect(0, 0, els.overlay.width, els.overlay.height);
}

function recordClip() {
  if (!state.stream || state.recorder) return;
  const types = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  const mimeType = types.find((t) => window.MediaRecorder?.isTypeSupported?.(t));
  const rec = new MediaRecorder(state.stream, mimeType ? { mimeType, videoBitsPerSecond: 12e6 } : undefined);
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const secs = +els.recSeconds.value;
  let left = secs;
  els.recBadge.hidden = false; els.recBadge.querySelector('span').textContent = `${left}s`;
  const timer = setInterval(() => { left--; els.recBadge.querySelector('span').textContent = `${left}s`; }, 1000);
  rec.onstop = async () => {
    clearInterval(timer);
    state.recorder = null;
    const blob = new Blob(chunks, { type: rec.mimeType || 'video/webm' });
    stopCamera();
    state.videoName = `Registrazione webcam ${new Date().toLocaleTimeString('it-IT')}`;
    await loadVideoSrc(URL.createObjectURL(blob));
    setStatus('Clip registrata. Avvia l\'analisi.');
  };
  state.recorder = rec;
  rec.start(500);
  setTimeout(() => rec.state !== 'inactive' && rec.stop(), secs * 1000);
}

// ------------------------------------------------------------------ calibrazione manuale
els.calibBtn.addEventListener('click', () => {
  if (!els.video.videoWidth) { setStatus('Carica prima un video.'); return; }
  stopPlayback();
  state.calibrating = true; state.calibPts = [];
  els.viewer.classList.add('calibrating');
  els.calibHint.hidden = false;
});
els.calibCancel.addEventListener('click', endCalib);
els.calibClear.addEventListener('click', () => {
  state.mmPerPx = null; state.calibPts = []; state.calibPx = null;
  els.calibClear.hidden = true;
  els.calibStatus.textContent = 'Scala: automatica';
  if (state.frames) { drawOverlay(state.frameIdx); reanalyze(); }
});
els.calibMm.addEventListener('change', applyCalib);
els.overlay.addEventListener('click', (e) => {
  if (!state.calibrating) return;
  const r = els.overlay.getBoundingClientRect();
  const x = ((e.clientX - r.left) / r.width) * els.overlay.width;
  const y = ((e.clientY - r.top) / r.height) * els.overlay.height;
  state.calibPts.push({ x, y });
  drawCalib();
  if (state.calibPts.length === 2) {
    const [a, b] = state.calibPts;
    state.calibPx = Math.hypot(a.x - b.x, a.y - b.y);
    endCalib();
    if (!+els.calibMm.value) { els.calibStatus.textContent = `Segmento di ${state.calibPx.toFixed(0)} px: inserisci la lunghezza reale in mm.`; els.calibMm.focus(); }
    else applyCalib();
  }
});
function endCalib() { state.calibrating = false; els.viewer.classList.remove('calibrating'); els.calibHint.hidden = true; }
function applyCalib() {
  const mm = +els.calibMm.value;
  if (!state.calibPx || !mm) return;
  state.mmPerPx = mm / state.calibPx;
  els.calibStatus.textContent = `Scala manuale: ${state.mmPerPx.toFixed(3)} mm/px (${mm} mm su ${state.calibPx.toFixed(0)} px)`;
  els.calibClear.hidden = false;
  reanalyze();
}
function drawCalib() {
  const w = Math.max(2, els.overlay.width / 480);
  octx.strokeStyle = '#ffb547'; octx.fillStyle = '#ffb547'; octx.lineWidth = w;
  state.calibPts.forEach((p) => { octx.beginPath(); octx.arc(p.x, p.y, w * 3, 0, Math.PI * 2); octx.fill(); });
  if (state.calibPts.length === 2) { octx.beginPath(); octx.moveTo(state.calibPts[0].x, state.calibPts[0].y); octx.lineTo(state.calibPts[1].x, state.calibPts[1].y); octx.stroke(); }
}

// ------------------------------------------------------------------ rendering risultati
function clearResults() {
  state.frames = null; state.result = null; state.evaluation = null;
  els.results.hidden = true; els.transport.hidden = true; els.events.hidden = true;
  octx.clearRect(0, 0, els.overlay.width, els.overlay.height);
}

const fmt = (v, d = 1) => (v == null || !Number.isFinite(v) ? '–' : v.toFixed(d));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const STATUS_TXT = { ok: 'Nel range', low: 'Sotto il range', high: 'Sopra il range', info: 'Informativo', na: 'n.d.' };

function renderResults() {
  const r = state.result, ev = state.evaluation;
  els.results.hidden = false;
  // chip riassuntivi
  const chips = [];
  if (r.view === 'side') {
    chips.push(['Vista', 'laterale ' + (r.side === 'left' ? 'sinistra' : 'destra')]);
    chips.push(['Cicli', r.cycles.length]);
    chips.push(['Cadenza', `${fmt(r.metrics.cadence.mean, 0)} rpm`]);
    chips.push(['Scala', r.mmPerPx ? `${r.mmPerPx.toFixed(2)} mm/px (${r.scaleSource === 'manual' ? 'manuale' : 'pedivella'})` : 'non disponibile']);
  } else {
    chips.push(['Vista', 'frontale']);
    chips.push(['Cicli', `${r.legs.l.cycles.length} sx · ${r.legs.r.cycles.length} dx`]);
    chips.push(['Unità', r.unit === 'mm' ? 'mm' : '% larghezza bacino']);
  }
  if (ev.reliability) chips.push(['Precisione', `${ev.reliability.label.toLowerCase()} · ginocchio ±${ev.reliability.err.knee}°`]);
  chips.push(['Campionamento', `${fmt(r.fps, 0)} fps`]);
  chips.push(['Rilevamento', `${fmt(r.detectionRate * 100, 0)}%`]);
  const nOk = ev.items.filter((i) => i.status === 'ok').length, nOut = ev.items.filter((i) => i.status === 'low' || i.status === 'high').length;
  chips.push(['Valutazione', `${nOk} nel range · ${nOut} da rivedere`]);
  els.chips.innerHTML = chips.map(([k, v]) => `<span class="chip">${k} <b>${esc(v)}</b></span>`).join('');

  els.warnings.innerHTML = r.quality.warnings.map((w) => `<div class="warning ${w.level}"><span>${w.level === 'warn' ? '⚠' : 'ℹ'}</span><span>${esc(w.text)}</span></div>`).join('');

  const ICON = { action: '!', consider: '?', ok: '✓', info: 'i' };
  els.recs.innerHTML = ev.recommendations.map((x) => `<li class="${x.level}"><span class="ico">${ICON[x.level]}</span><div><div class="area">${esc(x.area)}</div>${esc(x.text)}</div></li>`).join('');

  renderSaddle(r);
  renderMetrics(ev.items);
  renderCharts(r, ev);
}

function renderSaddle(r) {
  const card = $('saddle-card');
  if (r.view !== 'side') {
    card.querySelector('h3').textContent = 'Riepilogo vista frontale';
    els.saddleBox.innerHTML = '';
    const u = r.unit;
    els.bodyTable.innerHTML = [
      ['Escursione ginocchio sx / dx', `${fmt(r.legs.l.travel.mean)} / ${fmt(r.legs.r.travel.mean)} ${u}`],
      ['Allineamento in spinta sx / dx', `${fmt(r.legs.l.devPush.mean)} / ${fmt(r.legs.r.devPush.mean)} ${u}`],
      ['Oscillazione bacino', `${fmt(r.pelvis.range)}°`],
      ['Spostamento laterale bacino', `${fmt(r.lateralShift)} ${u}`],
      ['Cadenza', `${fmt(r.legs.r.cadence.mean, 0)} rpm`],
    ].map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');
    return;
  }
  card.querySelector('h3').textContent = 'Altezza sella e misure';
  const s = r.saddle;
  if (s && Number.isFinite(s.deltaMm)) {
    const d = s.deltaMm;
    const dir = Math.abs(d) < 3 ? 'nessuna modifica necessaria' : d > 0 ? 'alzare la sella' : 'abbassare la sella';
    const lo = Math.min(...s.rangeMm), hi = Math.max(...s.rangeMm);
    const inRange = lo <= 0 && hi >= 0;
    els.saddleBox.innerHTML = `
      <div class="saddle-delta"><span class="num" style="color:${inRange ? 'var(--ok)' : 'var(--accent-2)'}">${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d).toFixed(0)} mm</span><span class="dir">${dir}</span></div>
      <div class="meta">Per portare la flessione del ginocchio a ${s.targetFlex.toFixed(1)}° (centro del range). Intervallo utile: ${signed(lo)} / ${signed(hi)} mm lungo il piantone a ${s.seatTubeDeg}°.</div>
      ${Number.isFinite(state.evaluation?.saddleUnc) ? `<div class="meta">Margine della stima: <b>±${state.evaluation.saddleUnc.toFixed(0)} mm</b> (${state.evaluation.reliability.label.toLowerCase()}: ginocchio ±${state.evaluation.reliability.err.knee}°, ${s.mmPerDeg.toFixed(1)} mm di sella per grado). Le modifiche più piccole del margine sono da verificare.</div>` : ''}`;
  } else {
    els.saddleBox.innerHTML = '<p class="meta">Correzione non calcolabile: serve la scala (cerchio della pedivella o calibrazione manuale).</p>';
  }
  const b = r.body;
  const rows = [
    ['Coscia (anca–ginocchio)', b.thighMm, 'centri articolari stimati'],
    ['Gamba (ginocchio–caviglia)', b.shankMm, ''],
    ['Anca dietro il movimento centrale', b.hipBehindBBmm, 'indicatore di arretramento'],
    ['Anca sopra il movimento centrale', b.hipAboveBBmm, ''],
    ['Polso davanti all\'anca', b.wristAheadHipMm, 'indicatore di reach'],
    ['Polso sotto la spalla', b.wristBelowShoulderMm, ''],
    ['Spalla–polso', b.shoulderToWristMm, ''],
  ];
  els.bodyTable.innerHTML = rows.map(([k, v, sub]) => `<tr><td>${k}${sub ? `<span class="sub">${sub}</span>` : ''}</td><td>${v == null ? '–' : fmt(v, 0) + ' mm'}</td></tr>`).join('');
}
const signed = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(0)}`;

function renderMetrics(items) {
  const ref = state.ref?.view === state.view ? state.ref.metrics : null;
  els.metrics.innerHTML = items.map((it) => {
    let bar = '';
    if (it.range && Number.isFinite(it.value)) {
      const span = it.range[1] - it.range[0];
      const lo = Math.min(it.range[0] - span, it.value - span * 0.2, ref?.[it.key] ?? Infinity), hi = Math.max(it.range[1] + span, it.value + span * 0.2, ref?.[it.key] ?? -Infinity);
      const P = (v) => `${((v - lo) / (hi - lo)) * 100}%`;
      bar = `<div class="rangebar"><div class="ok" style="left:${P(it.range[0])};width:calc(${P(it.range[1])} - ${P(it.range[0])})"></div>${ref?.[it.key] != null ? `<div class="ref" style="left:${P(ref[it.key])}" title="sessione di confronto"></div>` : ''}<div class="mk" style="left:${P(it.value)}"></div></div>
        <div class="rangelbl"><span>${fmt(lo, 0)}</span><span>obiettivo ${it.range[0]}–${it.range[1]} ${it.unit}</span><span>${fmt(hi, 0)}</span></div>`;
    }
    let delta = '';
    if (ref?.[it.key] != null && Number.isFinite(it.value)) {
      const d = it.value - ref[it.key];
      delta = `<span class="delta-up">${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(1)} vs confronto</span>`;
    }
    return `<div class="metric">
      <div class="top"><span class="name">${esc(it.label)}</span><span class="badge ${it.certain === false && it.status !== 'ok' ? 'uncertain' : it.status}">${STATUS_TXT[it.status]}${it.certain === false && it.status !== 'ok' ? ' (incerto)' : ''}</span></div>
      <div class="val">${fmt(it.value, it.unit === 'mm' || it.unit === 'rpm' ? 0 : 1)}<small>${it.unit}${it.sd ? ` ± ${fmt(it.sd, 1)}` : ''}</small></div>
      ${bar}
      <p class="hint">${esc(it.hint)}</p>
      <div class="foot"><span class="ev">evidenza ${it.evidence}</span>${it.err != null ? `<span>incertezza ±${it.err} ${it.unit}</span>` : ''}${delta}</div>
    </div>`;
  }).join('');
}

function chartBox(title) {
  const div = document.createElement('div');
  div.className = 'chart';
  div.innerHTML = `<h4>${title}</h4><canvas></canvas>`;
  els.charts.appendChild(div);
  return div.querySelector('canvas');
}

function renderCharts(r) {
  els.charts.innerHTML = '';
  if (r.view === 'side') {
    const kt = KNEE_TARGET[els.intensity.value];
    const xt = [0, 90, 180, 270, 360].map((v) => ({ v, t: ['12', '3', '6', '9', '12'][v / 90] }));
    const crankX = r.curves.kneeFlex.unit === 'crank';
    const common = { x: r.curves.kneeFlex.x, xLabel: crankX ? 'posizione pedivella (ore)' : '% ciclo', xTicks: crankX ? xt : null };
    const draws = [];
    const c1 = chartBox('Flessione del ginocchio nel ciclo (media ± DS)');
    draws.push(() => lineChart(c1, { ...common, series: [{ y: r.curves.kneeFlex.mean, sd: r.curves.kneeFlex.sd, color: COLORS.leg, label: 'ginocchio' }], band: kt, yLabel: '°' }));
    const c2 = chartBox('Angolo dell\'anca nel ciclo');
    draws.push(() => lineChart(c2, { ...common, series: [{ y: r.curves.hip.mean, sd: r.curves.hip.sd, color: COLORS.torso, label: 'anca' }], band: PROFILES[els.profile.value].hipMin, yLabel: '°' }));
    const c3 = chartBox('Caviglia e inclinazione del piede');
    draws.push(() => lineChart(c3, { ...common, series: [{ y: r.curves.ankle.mean, sd: r.curves.ankle.sd, color: COLORS.upper, label: 'angolo caviglia' }, { y: r.curves.toeDown.mean, sd: r.curves.toeDown.sd, color: COLORS.crank, label: 'punta in giù' }], yLabel: '°' }));
    const c4 = chartBox('Estensione del ginocchio ciclo per ciclo (ripetibilità)');
    draws.push(() => lineChart(c4, { x: r.cycles.map((_, k) => k + 1), series: [{ y: r.cycles.map((c) => c.kneeExt), color: COLORS.leg, label: 'flessione minima', points: true }], band: kt, xLabel: 'ciclo', yLabel: '°' }));
    requestAnimationFrame(() => draws.forEach((d) => d()));
    state.redrawCharts = () => draws.forEach((d) => d());
  } else {
    const c1 = chartBox('Traiettoria delle ginocchia vista frontale');
    const c2 = chartBox('Inclinazione del bacino e delle spalle nel tempo');
    const c3 = chartBox('Escursione laterale del ginocchio per ciclo');
    const t = state.frames.map((f) => f.t);
    const n = Math.max(r.legs.l.cycles.length, r.legs.r.cycles.length);
    const draws = [
      () => pathChart(c1, [{ pts: r.legs.l.path, color: COLORS.left, label: 'sinistra' }, { pts: r.legs.r.path.map((p) => p && { x: -p.x, y: p.y }), color: COLORS.right, label: 'destra' }], r.unit),
      () => lineChart(c2, { x: t, series: [{ y: r.pelvis.series, color: COLORS.torso, label: 'bacino' }, { y: r.shoulders.series, color: COLORS.upper, label: 'spalle' }], xLabel: 's', yLabel: '°' }),
      () => lineChart(c3, { x: Array.from({ length: n }, (_, k) => k + 1), series: [{ y: r.legs.l.cycles.map((c) => conv(r, c.travelPx)), color: COLORS.left, label: 'sinistra', points: true }, { y: r.legs.r.cycles.map((c) => conv(r, c.travelPx)), color: COLORS.right, label: 'destra', points: true }], xLabel: 'ciclo', yLabel: r.unit }),
    ];
    requestAnimationFrame(() => draws.forEach((d) => d()));
    state.redrawCharts = () => draws.forEach((d) => d());
  }
}
const conv = (r, px) => (r.mmPerPx ? px * r.mmPerPx : (px / r.hipWidthPx) * 100);
let resizeT;
window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => state.redrawCharts?.(), 150); });

// ------------------------------------------------------------------ fotogrammi chiave
let snapToken = 0;
async function generateSnapshots() {
  const r = state.result;
  const token = ++snapToken;
  els.snapshots.innerHTML = '';
  if (!r) return;
  const list = r.view === 'side'
    ? [['maxExt', 'Massima estensione del ginocchio'], ['three', 'Pedivella a ore 3 (KOPS)'], ['hipMin', 'Anca più chiusa (ore 12)']]
    : [['front', 'Vista frontale con traiettoria delle ginocchia']];
  const v = els.video;
  const keep = state.frameIdx;
  for (const [key, caption] of list) {
    const i = key === 'front' ? Math.min(state.frames.length - 1, Math.round(r.fps * 2)) : r.events[key];
    if (i == null) continue;
    await seekTo(state.frames[i].t);
    if (token !== snapToken) return;
    const c = document.createElement('canvas');
    const scale = Math.min(1, 960 / v.videoWidth);
    c.width = v.videoWidth * scale; c.height = v.videoHeight * scale;
    const ctx = c.getContext('2d');
    ctx.drawImage(v, 0, 0, c.width, c.height);
    const ov = document.createElement('canvas');
    ov.width = v.videoWidth; ov.height = v.videoHeight;
    const st = Object.fromEntries(state.evaluation.items.map((it) => [it.key, it.status]));
    if (r.view === 'side') drawSagittal(ov.getContext('2d'), r, i, st); else drawFrontal(ov.getContext('2d'), r, i);
    ctx.drawImage(ov, 0, 0, c.width, c.height);
    const fig = document.createElement('figure');
    fig.innerHTML = `<img alt="${caption}" src="${c.toDataURL('image/jpeg', 0.85)}"><figcaption>${caption} · ${state.frames[i].t.toFixed(2)} s</figcaption>`;
    fig.querySelector('img').addEventListener('click', () => showFrame(i));
    els.snapshots.appendChild(fig);
  }
  if (token === snapToken) showFrame(keep);
}

// ------------------------------------------------------------------ sessioni, confronto, export
const STORE = 'bikemotion_sessions_v1';
function loadSessions() { try { return JSON.parse(localStorage.getItem(STORE) || '[]'); } catch { return []; } }
function saveSessions(s) { try { localStorage.setItem(STORE, JSON.stringify(s)); } catch (e) { setStatus('Impossibile salvare: ' + e.message); } }
function refreshSessions() {
  const s = loadSessions();
  els.compare.innerHTML = '<option value="">Confronta con…</option>' + s.map((x) => `<option value="${x.id}">${esc(x.name)} · ${new Date(x.date).toLocaleDateString('it-IT')}</option>`).join('');
}
$('save-session').addEventListener('click', () => {
  if (!state.evaluation) return;
  const name = prompt('Nome della sessione (es. "Prima della modifica sella")', state.videoName || 'Sessione');
  if (!name) return;
  const s = loadSessions();
  s.unshift({ id: Date.now().toString(36), name, date: Date.now(), view: state.view, profile: els.profile.value, metrics: Object.fromEntries(state.evaluation.items.map((i) => [i.key, Number.isFinite(i.value) ? i.value : null])) });
  saveSessions(s.slice(0, 50));
  refreshSessions();
  setStatus(`Sessione "${name}" salvata in questo browser.`);
});
els.compare.addEventListener('change', () => {
  state.ref = loadSessions().find((x) => x.id === els.compare.value) || null;
  if (state.evaluation) renderMetrics(state.evaluation.items);
});

function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
$('export-json').addEventListener('click', () => {
  if (!state.result) return;
  const r = state.result;
  const out = {
    app: 'BikeMotion Fit', date: new Date().toISOString(), video: state.videoName, view: r.view,
    settings: { profile: els.profile.value, intensity: els.intensity.value, ...currentOpts() },
    metrics: state.evaluation.items.map(({ key, label, unit, value, sd, range, status, evidence }) => ({ key, label, unit, value, sd, range, status, evidence })),
    recommendations: state.evaluation.recommendations,
    saddle: r.saddle ?? null, body: r.body ?? null, quality: r.quality,
    cycles: r.view === 'side' ? r.cycles : { left: r.legs.l.cycles, right: r.legs.r.cycles },
  };
  download(`bikemotion_${r.view}_${Date.now()}.json`, JSON.stringify(out, null, 2), 'application/json');
});
$('export-csv').addEventListener('click', () => {
  const r = state.result;
  if (!r) return;
  let rows;
  if (r.view === 'side') {
    const S = r.series, k = r.mmPerPx;
    rows = [['t_s', 'pedivella_deg', 'flessione_ginocchio_deg', 'anca_deg', 'caviglia_deg', 'busto_deg', 'spalla_deg', 'flessione_gomito_deg', 'piede_punta_giu_deg', 'kops_mm']];
    S.t.forEach((t, i) => rows.push([t, S.crank[i], S.kneeFlex[i], S.hip[i], S.ankle[i], S.torso[i], S.shoulder[i], S.elbowFlex[i], S.toeDown[i], S.kops[i] != null && k ? S.kops[i] * k : null]));
  } else {
    rows = [['t_s', 'bacino_deg', 'spalle_deg', `ginocchio_sx_lat_${r.unit}`, `ginocchio_dx_lat_${r.unit}`]];
    state.frames.forEach((f, i) => rows.push([f.t, r.pelvis.series[i], r.shoulders.series[i], r.legs.l.path[i]?.x, r.legs.r.path[i]?.x]));
  }
  download(`bikemotion_${r.view}_${Date.now()}.csv`, rows.map((row) => row.map((v) => (v == null ? '' : typeof v === 'number' ? v.toFixed(3) : v)).join(';')).join('\n'), 'text/csv');
});
$('print-btn').addEventListener('click', () => window.print());

// ------------------------------------------------------------------ tabella dei range (tab Metodo)
function renderRangesTable() {
  const P = PROFILES;
  const keys = Object.keys(P);
  const head = `<tr><th>Parametro</th>${keys.map((k) => `<th>${P[k].label}</th>`).join('')}<th>Evidenza</th></tr>`;
  const row = (name, fn, ev) => `<tr><td>${name}</td>${keys.map((k) => `<td class="num">${fn(P[k])}</td>`).join('')}<td><span class="ev">${ev}</span></td></tr>`;
  $('ranges-table').innerHTML = head
    + row('Flessione ginocchio, massima estensione', () => '30–40° (soglia) · 33–43° (endurance)', 'scientifica')
    + row('Flessione massima ginocchio', () => '100–120°', 'pratica')
    + row('Angolo anca chiuso', (p) => `${p.hipMin[0]}–${p.hipMin[1]}°`, 'pratica')
    + row('Busto sull\'orizzontale', (p) => `${p.torso[0]}–${p.torso[1]}°`, 'pratica')
    + row('Spalla (anca–spalla–gomito)', (p) => `${p.shoulder[0]}–${p.shoulder[1]}°`, 'indicativa')
    + row('Flessione gomito', (p) => `${p.elbowFlex[0]}–${p.elbowFlex[1]}°`, 'pratica')
    + row('Oscillazione verticale bacino', () => '≤ 20 mm', 'indicativa')
    + row('Angolo piantone predefinito', (p) => `${p.seatTube}°`, '—');
}

// ------------------------------------------------------------------ calcolatore
const calcIds = ['c-inseam', 'c-troch', 'c-height', 'c-crank'];
calcIds.forEach((id) => $(id).addEventListener('input', renderCalc));
function renderCalc() {
  const r = startingPoints({ inseamMm: +$('c-inseam').value || null, trochMm: +$('c-troch').value || null, heightMm: +$('c-height').value || null, crankMm: +$('c-crank').value || 172.5 });
  const rows = [];
  const mm = (v) => `${v.toFixed(0)} mm`;
  if (r.lemond) rows.push(['Altezza sella LeMond', '0,883 × cavallo, centro movimento centrale → sommità sella', mm(r.lemond)]);
  if (r.hamley) rows.push(['Altezza sella 109% (Hamley)', '1,09 × cavallo dal pedale, convertita al movimento centrale', mm(r.hamley)]);
  if (r.holliday) rows.push(['Altezza sella Holliday & Swart', '95–99% della lunghezza trocanterica (sella + pedivella)', `${mm(r.holliday[0])} – ${mm(r.holliday[1])}`]);
  if (r.setback) rows.push(['Arretramento sella', '10,3 ± 2,3% dell\'altezza sella (ciclisti allenati)', `${mm(r.setback[0])} – ${mm(r.setback[1])}`]);
  if (r.drop) rows.push(['Dislivello sella–manubrio', '13,0 ± 3,6% dell\'altezza sella (agonisti su strada)', `${mm(r.drop[0])} – ${mm(r.drop[1])}`]);
  if (r.reach) rows.push(['Reach sella–manubrio', '35,9 ± 1,2% della statura', `${mm(r.reach[0])} – ${mm(r.reach[1])}`]);
  $('calc-out').innerHTML = rows.length
    ? rows.map(([k, s, v]) => `<tr><td>${k}<span class="sub">${s}</span></td><td>${v}</td></tr>`).join('') + '<tr><td colspan="2" class="meta">Verifica poi in dinamica: flessione del ginocchio 30–40° in massima estensione.</td></tr>'
    : '<tr><td colspan="2" class="meta">Inserisci almeno il cavallo.</td></tr>';
}
