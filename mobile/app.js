// BikeMotion Fit Mobile: riprese guidate in tempo reale, analisi sul telefono e report combinato.
import { createPose } from '../js/pose.js';
import { evaluateFraming, levelFromGravity, lumaOf, SHOTS } from '../js/guide.js';
import { MARKER_PRESETS, makeTarget, sampleTarget, markerPlan, refineWithMarkers } from '../js/markers.js';
import { processVideo, loadBlob, snapshot } from '../js/videoproc.js';
import { analyzeSagittal, analyzeFrontal } from '../js/analysis.js';
import { PROFILES, KNEE_TARGET } from '../js/recommendations.js';
import { combineReport } from '../js/report.js';
import { MODE_INFO } from '../js/reliability.js';
import { SCENES as TUT_SCENES } from '../js/tutorial.js';
import { drawRawPose, drawSagittal, drawFrontal, lineChart, pathChart, COLORS } from '../js/draw.js';
import { listSessions, saveSession, deleteSession, compareSessions, buildPdf, storableReport } from './sessions.js';

const $ = (id) => document.getElementById(id);
const ORDER = ['side_right', 'side_left', 'front'];

const S = {
  marker: 'none', markerTarget: null, markerHits: [], markersSeen: 0,
  queue: [], qi: 0, clips: {}, results: {}, report: null,
  stream: null, livePose: null, raf: null, buffer: [], lastLm: null,
  gravity: null, level: null, luma: null,
  guidance: null, readySince: null, countdown: null, recorder: null, recStart: 0, recIssues: 0, recSamples: 0,
  forceUntil: 0, calibrating: false, wakeLock: null, voiceOn: true,
  speech: { cand: '', since: 0, last: '', lastAt: 0 },
  timers: { guide: 0, luma: 0 },
};

// ------------------------------------------------------------------ navigazione
function go(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
  window.scrollTo(0, 0);
}
document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => go(b.dataset.go)));

function toast(msg, ms = 2600) {
  const t = $('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), ms);
}

// ------------------------------------------------------------------ impostazioni
for (const [k, p] of Object.entries(PROFILES)) $('profile').add(new Option(p.label, k));
$('profile').value = 'road_race';
// scelta della modalità: con o senza adesivi (con il confronto di affidabilità)
const modes = $('mode-cards');
modes.innerHTML = ['markers', 'markerless'].map((m) => `<button class="mode${m === 'markerless' ? ' active' : ''}" data-mode="${m}">
  <div class="hd"><b>${MODE_INFO[m].title}</b><span>${MODE_INFO[m].badge}</span></div>
  <ul>${MODE_INFO[m].points.map((p) => `<li>${p}</li>`).join('')}</ul></button>`).join('');
modes.querySelector('[data-mode=markers]').after($('marker-color')); // i colori stanno sotto la scheda "Con adesivi"
const sw = $('marker-mode');
for (const [k, p] of Object.entries(MARKER_PRESETS)) {
  const b = document.createElement('button');
  b.dataset.m = k; b.innerHTML = `<i style="background:${p.swatch}"></i>${p.label}`;
  sw.appendChild(b);
}
function setMarker(m) {
  S.marker = m;
  sw.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x.dataset.m === m));
  S.markerTarget = m === 'none' ? null : makeTarget({ h: MARKER_PRESETS[m].h, tol: MARKER_PRESETS[m].tol });
}
modes.addEventListener('click', (e) => {
  const b = e.target.closest('.mode'); if (!b) return;
  modes.querySelectorAll('.mode').forEach((x) => x.classList.toggle('active', x === b));
  const withMarkers = b.dataset.mode === 'markers';
  $('marker-color').hidden = !withMarkers;
  setMarker(withMarkers ? (S.marker !== 'none' ? S.marker : 'green') : 'none');
});
sw.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setMarker(b.dataset.m); });

// nota nella preparazione in base alla modalità scelta
document.querySelector('#s-setup [data-go=s-prep]').addEventListener('click', () => {
  const on = S.marker !== 'none';
  $('prep-markers-tag').textContent = on ? 'da fare' : 'facoltativo';
  $('prep-markers').open = on;
  $('prep-mode-note').innerHTML = on
    ? `<b>Modalità con adesivi (${MARKER_PRESETS[S.marker].label.toLowerCase()}).</b> Applicali prima di iniziare: durante le riprese l'app ti dirà quanti ne vede. Se ne trova pochi, il report userà automaticamente i margini di errore più ampi.`
    : '<b>Modalità senza adesivi.</b> Puoi saltare la sezione degli adesivi. Precisione attesa: ginocchio ±5–9°, altezza sella ±12–20 mm; caviglia e piede poco affidabili. Abbigliamento aderente, luce e ripresa perpendicolare diventano ancora più importanti.';
});
const settings = () => ({
  profile: $('profile').value, intensity: $('intensity').value, crank: +$('crank').value || 172.5,
  crankMk: $('crank-mk').value === '' ? null : +$('crank-mk').value,
  duration: +$('duration').value, voice: $('voice').checked, auto: $('auto').checked,
});
document.querySelectorAll('.prep summary input').forEach((c) => c.addEventListener('click', (e) => e.stopPropagation()));

// ------------------------------------------------------------------ sensori (livella)
async function enableMotion() {
  try {
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      const r = await DeviceMotionEvent.requestPermission();
      if (r !== 'granted') return false;
    }
  } catch { return false; }
  if (!enableMotion.on) {
    window.addEventListener('devicemotion', (e) => { if (e.accelerationIncludingGravity) S.gravity = { ...e.accelerationIncludingGravity }; });
    enableMotion.on = true;
  }
  return true;
}
const screenAngle = () => (screen.orientation?.angle ?? window.orientation ?? 0);

// ------------------------------------------------------------------ voce
function unlockVoice() {
  if (!('speechSynthesis' in window)) return;
  speakText('Guida vocale attiva');
}
/**
 * Pronuncia un testo. Su Safari chiamare speak() subito dopo cancel() può far perdere la frase:
 * se c'è qualcosa in corso la si interrompe e la nuova parte dopo una breve pausa.
 */
let speakTimer = null;
function italianVoice() { return speechSynthesis.getVoices().find((x) => x.lang?.toLowerCase().startsWith('it')); }
function speakText(text, rate = 1.05) {
  if (!('speechSynthesis' in window) || !text) return;
  clearTimeout(speakTimer);
  const go = () => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'it-IT'; u.rate = rate;
    const v = italianVoice(); if (v) u.voice = v;
    speechSynthesis.speak(u);
  };
  if (speechSynthesis.speaking || speechSynthesis.pending) { speechSynthesis.cancel(); speakTimer = setTimeout(go, 160); }
  else go();
}
function stopSpeech() { clearTimeout(speakTimer); if ('speechSynthesis' in window) speechSynthesis.cancel(); }
if ('speechSynthesis' in window) { speechSynthesis.getVoices(); speechSynthesis.addEventListener?.('voiceschanged', () => speechSynthesis.getVoices()); }

function say(text, force = false) {
  if (!S.voiceOn || !settings().voice || !('speechSynthesis' in window) || !text) return;
  const now = performance.now();
  if (!force && text === S.speech.last && now - S.speech.lastAt < 9000) return;
  if (!force && now - S.speech.lastAt < 3500) return;
  speakText(text);
  S.speech.last = text; S.speech.lastAt = now;
}
/** Pronuncia l'istruzione solo se resta la stessa per un po' (evita di parlare a ogni sfarfallio). */
function sayStable(text) {
  const now = performance.now();
  if (text !== S.speech.cand) { S.speech.cand = text; S.speech.since = now; return; }
  if (now - S.speech.since > 1200) say(text);
}
$('voice-toggle').addEventListener('click', () => {
  S.voiceOn = !S.voiceOn;
  $('voice-toggle').textContent = S.voiceOn ? '🔊' : '🔇';
  if (!S.voiceOn) stopSpeech();
});

async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator && !S.wakeLock) S.wakeLock = await navigator.wakeLock.request('screen');
    if (!on && S.wakeLock) { await S.wakeLock.release(); S.wakeLock = null; }
  } catch { /* non supportato */ }
}

// ------------------------------------------------------------------ avvio riprese
$('start-shots').addEventListener('click', () => { S.clips = {}; S.results = {}; S.report = null; startShots(ORDER.slice()); });

async function startShots(queue) {
  unlockVoice();
  await enableMotion();
  S.queue = queue; S.qi = 0;
  go('s-shot');
  keepAwake(true);
  setInstruction('Avvio fotocamera…');
  try {
    await startCamera();
  } catch (e) {
    setInstruction('Fotocamera non disponibile: ' + e.message + '. Serve HTTPS e il permesso di usare la fotocamera.');
    return;
  }
  setInstruction('Carico il modello di posa…');
  try {
    if (!S.livePose) S.livePose = await createPose('lite');
  } catch (e) {
    setInstruction('Impossibile caricare il modello di posa (serve connessione la prima volta): ' + e.message);
    return;
  }
  $('marker-cal').hidden = S.marker === 'none';
  showIntro();
  loop();
}

async function startCamera() {
  if (S.stream) return;
  S.stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60 } },
  });
  const v = $('cam');
  v.srcObject = S.stream;
  await v.play();
  layoutCam();
  v.addEventListener('resize', layoutCam);
}
window.addEventListener('resize', layoutCam);

function layoutCam() {
  const v = $('cam');
  if (!v.videoWidth) return;
  const stage = $('cam-stage').getBoundingClientRect();
  const r = v.videoWidth / v.videoHeight;
  let w = stage.width, h = w / r;
  if (h > stage.height) { h = stage.height; w = h * r; }
  const box = $('cam-box');
  box.style.width = `${w}px`; box.style.height = `${h}px`;
  const c = $('cam-ov');
  if (c.width !== v.videoWidth || c.height !== v.videoHeight) { c.width = v.videoWidth; c.height = v.videoHeight; }
}

function stopCamera() {
  cancelAnimationFrame(S.raf); S.raf = null;
  if (S.stream) S.stream.getTracks().forEach((t) => t.stop());
  S.stream = null;
  $('cam').srcObject = null;
  keepAwake(false);
}

const shotKey = () => S.queue[S.qi];

// ------------------------------------------------------------------ istruzioni di posizionamento
const INTRO = {
  side_right: { title: 'Ripresa del lato destro', text: ['Telefono in <b>orizzontale</b> sul treppiede, sul lato <b>destro</b> della bici.', 'Perpendicolare alla bici, a 2,5–3 m, all\'altezza della sella.', 'Inquadra tutto: dalla testa alle ruote.'] },
  side_left: { title: 'Ripresa del lato sinistro', text: ['Sposta il treppiede sul lato <b>sinistro</b>, alla stessa distanza e altezza.', 'Telefono in orizzontale, perpendicolare alla bici.', 'Stesse mani sul manubrio della ripresa precedente.'] },
  front: { title: 'Ripresa frontale', text: ['Telefono in <b>verticale</b> davanti alla bici, sull\'asse della ruota anteriore.', 'A 2–3 m, all\'altezza delle ginocchia.', 'Le ginocchia non devono essere coperte dal manubrio.'] },
};
function showIntro() {
  const k = shotKey();
  setInstruction('Posiziona il telefono come indicato.');
  $('checks').innerHTML = '';
  const info = INTRO[k];
  $('shot-step').textContent = `Ripresa ${S.qi + 1} di ${S.queue.length}`;
  $('shot-name').textContent = SHOTS[k].label;
  $('intro-title').textContent = info.title;
  $('intro-text').innerHTML = `<ul>${info.text.map((t) => `<li>${t}</li>`).join('')}</ul>`;
  $('topview').innerHTML = topView(k);
  $('shot-intro').hidden = false;
  $('shot-review').hidden = true;
  S.buffer = []; S.readySince = null;
  say(info.title + '. ' + info.text[0].replace(/<[^>]+>/g, ''), true);
}
$('intro-ok').addEventListener('click', () => { $('shot-intro').hidden = true; S.buffer = []; });

function topView(k) {
  // bici vista dall'alto, anteriore in alto; il lato destro del ciclista è a destra
  const bike = `<g stroke="#4b5263" stroke-width="5" stroke-linecap="round"><line x1="100" y1="18" x2="100" y2="58"/><line x1="100" y1="88" x2="100" y2="128"/><line x1="100" y1="50" x2="100" y2="100"/><line x1="84" y1="40" x2="116" y2="40"/></g>
    <ellipse cx="100" cy="76" rx="16" ry="22" fill="#2f3646"/><circle cx="100" cy="58" r="8" fill="#8b93a3"/>
    <text x="100" y="12" text-anchor="middle" font-size="9" fill="#8b93a3" font-family="Inter">avanti</text>`;
  const phone = (x, y, rot) => `<g transform="translate(${x} ${y}) rotate(${rot})"><rect x="-9" y="-15" width="18" height="30" rx="3" fill="#3dd6c4"/><path d="M0 -15 L-26 -55 M0 -15 L26 -55" stroke="#3dd6c4" stroke-dasharray="3 3" stroke-width="1.5"/></g>`;
  const label = (x, y, t) => `<text x="${x}" y="${y}" text-anchor="middle" font-size="10" fill="#c9ced8" font-family="Inter">${t}</text>`;
  if (k === 'side_right') return bike + phone(172, 76, -90) + label(172, 110, '2,5–3 m');
  if (k === 'side_left') return bike + phone(28, 76, 90) + label(28, 110, '2,5–3 m');
  return bike + phone(100, 150, 0) + label(155, 154, '2–3 m davanti');
}

// ------------------------------------------------------------------ ciclo live
const small = document.createElement('canvas');
const sctx = small.getContext('2d', { willReadFrequently: true });

function loop() {
  S.raf = requestAnimationFrame(loop);
  const v = $('cam');
  if (!S.stream || v.readyState < 2 || !S.livePose) return;
  const now = performance.now();
  const lm = S.livePose.detect(v, v.videoWidth, v.videoHeight, now);
  S.lastLm = lm;
  S.buffer.push({ t: now / 1000, lm });
  while (S.buffer.length && S.buffer[0].t < now / 1000 - 3.5) S.buffer.shift();
  if (S.gravity) S.level = levelFromGravity(S.gravity, screenAngle());

  if (now - S.timers.luma > 300) {
    S.timers.luma = now;
    // luminosità su un'immagine piccola; adesivi su una più grande (960 px): da 15 mm a 480 px sono 2–3 px
    // e metà non verrebbero visti
    const kM = S.markerTarget && lm ? Math.min(1, 960 / v.videoWidth) : Math.min(1, 480 / v.videoWidth);
    small.width = Math.round(v.videoWidth * kM); small.height = Math.round(v.videoHeight * kM);
    sctx.drawImage(v, 0, 0, small.width, small.height);
    const img = sctx.getImageData(0, 0, small.width, small.height);
    const k = kM;
    S.luma = lumaOf(img);
    if (S.markerTarget && lm) {
      const sh = SHOTS[shotKey()];
      const plan = markerPlan(sh.view, sh.side);
      const r = refineWithMarkers(img, k, lm, plan, S.markerTarget);
      S.markersSeen = r.hits;
      S.markerBlur = r.blur.crankRel ?? r.blur.ankleRel ?? null;
      S.markerHits = plan.map((m) => (m.idx != null ? (r.lm[m.idx].marker ? r.lm[m.idx] : null) : r.extra?.[m.key])).filter(Boolean);
    }
  }

  drawLive(lm);
  if (now - S.timers.guide > 200) { S.timers.guide = now; guide(now); }
}

function drawLive(lm) {
  const c = $('cam-ov'), ctx = c.getContext('2d');
  drawRawPose(ctx, lm);
  const w = c.width, h = c.height, lw = Math.max(2, w / 400);
  // cornice di riferimento
  ctx.setLineDash([lw * 4, lw * 4]); ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = lw;
  ctx.strokeRect(w * 0.04, h * 0.04, w * 0.92, h * 0.92);
  ctx.setLineDash([]);
  // orizzonte (livella)
  if (S.level) {
    const ok = Math.abs(S.level.roll) <= 2;
    ctx.save(); ctx.translate(w / 2, h / 2); ctx.rotate(-S.level.roll * Math.PI / 180);
    ctx.strokeStyle = ok ? 'rgba(74,222,128,0.9)' : 'rgba(251,191,36,0.95)'; ctx.lineWidth = lw * 1.5;
    ctx.beginPath(); ctx.moveTo(-w * 0.22, 0); ctx.lineTo(-w * 0.04, 0); ctx.moveTo(w * 0.04, 0); ctx.lineTo(w * 0.22, 0); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = lw;
    ctx.beginPath(); ctx.moveTo(w / 2 - w * 0.03, h / 2); ctx.lineTo(w / 2 + w * 0.03, h / 2); ctx.stroke();
  }
  // adesivi trovati
  ctx.strokeStyle = '#5cff3a'; ctx.lineWidth = lw * 1.2;
  for (const p of S.markerHits) { ctx.beginPath(); ctx.arc(p.x, p.y, lw * 7, 0, Math.PI * 2); ctx.stroke(); }
}

function setInstruction(text, cls = '') {
  const el = $('instruction');
  el.textContent = text;
  el.className = 'instruction' + (cls ? ' ' + cls : '');
}

function guide(now) {
  const k = shotKey();
  const v = $('cam');
  const plan = S.markerTarget ? markerPlan(SHOTS[k].view, SHOTS[k].side) : null;
  const g = evaluateFraming(S.buffer, {
    shot: k, width: v.videoWidth, height: v.videoHeight, level: S.level, luma: S.luma,
    markers: plan ? { seen: S.markersSeen, expected: plan.length, blur: S.markerBlur } : null,
  });
  S.guidance = g;
  // prima i controlli da sistemare, poi quelli ok riassunti in un solo chip
  const bad = g.checks.filter((c) => c.state === 'bad');
  const ok = g.checks.filter((c) => c.state === 'ok');
  const pedal = ok.find((c) => c.id === 'pedal');
  $('checks').innerHTML = bad.map((c) => `<span class="bad">! ${c.label}</span>`).join('')
    + (ok.length ? `<span class="ok" title="${ok.map((c) => c.label).join(', ')}">✓ ${ok.length}/${g.checks.filter((c) => c.state !== 'unknown').length} ok</span>` : '')
    + (pedal ? `<span class="ok">${pedal.label}</span>` : '')
    + (g.checks.some((c) => c.id === 'level' && c.state === 'unknown') ? '<span class="unknown">livella n.d.</span>' : '');

  const introOpen = !$('shot-intro').hidden || !$('shot-review').hidden;
  if (S.recorder) {
    S.recSamples++;
    if (!g.checks.find((c) => c.id === 'detect')?.ok) { S.recIssues++; say('Resta nell\'inquadratura.'); }
    const left = Math.max(0, settings().duration - (now - S.recStart) / 1000);
    setInstruction(`Registrazione… ${left.toFixed(0)} s`, 'rec');
    $('rec-prog').style.strokeDashoffset = String(226.2 * (left / settings().duration));
    return;
  }
  if (introOpen) return;
  if (S.calibrating) { setInstruction('Tocca un adesivo sullo schermo per tarare il colore.'); return; }

  if (g.ready) {
    S.readySince ??= now;
    setInstruction(settings().auto ? 'Inquadratura perfetta: continua a pedalare, parto tra poco.' : 'Inquadratura perfetta: premi il pulsante rosso.', 'ready');
    if (settings().auto && !S.countdown && now - S.readySince > 1500) startCountdown();
  } else {
    S.readySince = null;
    if (S.countdown) cancelCountdown();
    setInstruction(g.primary);
    sayStable(g.primary);
  }
  $('rec-btn').classList.toggle('waiting', !g.ready);
}

// ------------------------------------------------------------------ registrazione
$('rec-btn').addEventListener('click', () => {
  if (S.recorder) { stopRecording(); return; }
  if (S.countdown) { cancelCountdown(); return; }
  if (!S.stream) return;
  if (!S.guidance?.ready && performance.now() > S.forceUntil) {
    S.forceUntil = performance.now() + 3000;
    toast('Inquadratura non ancora corretta. Tocca di nuovo per registrare comunque.');
    return;
  }
  startCountdown();
});

function startCountdown() {
  let n = 3;
  const el = $('countdown');
  el.hidden = false; el.textContent = n;
  say('Pronto. Registrazione tra tre secondi.', true);
  S.countdown = setInterval(() => {
    n--;
    if (n <= 0) { cancelCountdown(); startRecording(); return; }
    el.textContent = n;
  }, 1000);
}
function cancelCountdown() {
  clearInterval(S.countdown); S.countdown = null;
  $('countdown').hidden = true;
}

function pickMime() {
  const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  return types.find((t) => window.MediaRecorder?.isTypeSupported?.(t));
}

function startRecording() {
  if (S.recorder || !S.stream) return;
  const key = shotKey(); // la clip appartiene alla ripresa in corso anche se l'utente cambia schermata
  const mime = pickMime();
  const rec = new MediaRecorder(S.stream, mime ? { mimeType: mime, videoBitsPerSecond: 10e6 } : undefined);
  const trackFps = S.stream.getVideoTracks()[0]?.getSettings?.().frameRate || 30;
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.onstop = () => {
    const blob = new Blob(chunks, { type: rec.mimeType || mime || 'video/mp4' });
    const quality = S.recSamples ? 1 - S.recIssues / S.recSamples : 1;
    S.clips[key] = { blob, quality, settingsAt: settings(), fps: trackFps };
    S.recorder = null;
    $('rec-btn').classList.remove('recording');
    $('rec-prog').style.strokeDashoffset = '226.2';
    say('Ripresa completata.', true);
    showReview(blob, quality);
  };
  S.recorder = rec; S.recStart = performance.now(); S.recIssues = 0; S.recSamples = 0;
  $('rec-btn').classList.add('recording');
  rec.start(500);
  say('Registrazione avviata. Pedala regolare.', true);
  S.recTimer = setTimeout(stopRecording, settings().duration * 1000);
}
function stopRecording() {
  clearTimeout(S.recTimer);
  if (S.recorder && S.recorder.state !== 'inactive') S.recorder.stop();
}

function showReview(blob, quality) {
  const rv = $('review-video');
  rv.src = URL.createObjectURL(blob);
  rv.play().catch(() => {});
  const pct = Math.round(quality * 100);
  $('review-text').textContent = pct >= 90
    ? `Ciclista visibile per il ${pct}% della ripresa. Ottimo.`
    : `Ciclista visibile solo per il ${pct}% della ripresa: valuta di rifarla.`;
  $('review-ok').textContent = S.qi + 1 < S.queue.length ? 'Ripresa successiva' : 'Analizza';
  $('shot-review').hidden = false;
}
$('review-redo').addEventListener('click', () => { $('shot-review').hidden = true; S.buffer = []; S.readySince = null; });
$('review-ok').addEventListener('click', () => {
  if ($('shot-review').hidden || S.recorder) return;
  $('review-video').pause();
  nextShot();
});
$('shot-skip').addEventListener('click', () => {
  if (S.recorder) return;
  cancelCountdown();
  toast(`${SHOTS[shotKey()].label}: ripresa saltata.`);
  nextShot();
});
$('shot-close').addEventListener('click', () => {
  if (S.recorder) { S.recorder.onstop = null; S.recorder.stop(); S.recorder = null; }
  cancelCountdown(); stopCamera(); stopSpeech();
  go('s-home');
});

function nextShot() {
  if (S.recorder) return;
  cancelCountdown();
  $('shot-review').hidden = true;
  S.qi++;
  if (S.qi < S.queue.length) { showIntro(); return; }
  stopCamera();
  if (S.redo) { S.redo = null; $('redo-btn').hidden = false; }
  // con "Rifai" la coda contiene una sola ripresa: le altre restano in S.results e vengono ricombinate
  runAnalysis(S.queue.filter((k) => S.clips[k]));
}

// ------------------------------------------------------------------ taratura colore adesivi
$('marker-cal').addEventListener('click', () => { S.calibrating = true; toast('Tocca un adesivo sullo schermo.'); });
$('cam-ov').addEventListener('pointerdown', (e) => {
  if (!S.calibrating) return;
  const v = $('cam'), c = $('cam-ov');
  const r = c.getBoundingClientRect();
  const x = ((e.clientX - r.left) / r.width) * v.videoWidth, y = ((e.clientY - r.top) / r.height) * v.videoHeight;
  const tmp = document.createElement('canvas');
  tmp.width = v.videoWidth; tmp.height = v.videoHeight;
  const tctx = tmp.getContext('2d', { willReadFrequently: true });
  tctx.drawImage(v, 0, 0);
  const t = sampleTarget(tctx.getImageData(0, 0, tmp.width, tmp.height), x, y, 4);
  S.calibrating = false;
  if (t) { S.markerTarget = t; toast('Colore degli adesivi tarato.'); }
  else toast('Colore troppo spento: tocca esattamente il centro di un adesivo fluo.');
});

// ------------------------------------------------------------------ analisi
async function runAnalysis(keys) {
  go('s-process');
  keepAwake(true);
  if (!keys.length) { $('proc-status').textContent = 'Nessuna ripresa da analizzare.'; return; }
  const list = $('proc-list');
  list.innerHTML = keys.map((k) => `<div class="proc" id="p-${k}"><div class="top"><span>${SHOTS[k].label}</span><span class="muted" id="pt-${k}">in attesa</span></div><div class="bar"><div id="pb-${k}"></div></div></div>`).join('');
  $('proc-status').textContent = 'Carico il modello di posa ad alta precisione…';
  let pose;
  try { pose = await createPose('full'); }
  catch (e) { $('proc-status').textContent = 'Errore nel caricamento del modello: ' + e.message; return; }
  const st = settings();
  const v = $('proc-video');
  for (const k of keys) {
    const sh = SHOTS[k];
    $('pt-' + k).textContent = 'analisi…';
    await loadBlob(v, S.clips[k].blob);
    const t0 = performance.now();
    const frames = await processVideo(v, pose, {
      // 30 fps bastano: il picco del ginocchio è affinato con una parabola (a 60 fps l'errore non migliora
      // e il tempo di analisi raddoppia); sotto i 30 fps si usa la frequenza reale per non duplicare fotogrammi
      fps: Math.max(15, Math.min(30, Math.round(S.clips[k].fps || 30))), start: 0.3,
      markers: S.markerTarget ? { target: S.markerTarget, plan: markerPlan(sh.view, sh.side) } : null,
      onProgress: (p) => {
        $('pb-' + k).style.width = `${Math.round(p * 100)}%`;
        const el = (performance.now() - t0) / 1000;
        $('pt-' + k).textContent = p > 0.05 ? `${Math.ceil((el / p) * (1 - p))} s` : 'analisi…';
      },
    });
    let res;
    if (sh.view === 'side') {
      res = analyzeSagittal(frames, { side: sh.side, crankLengthMm: st.crank, crankMarkerMm: st.crankMk, seatTubeDeg: PROFILES[st.profile].seatTube, kneeTarget: KNEE_TARGET[st.intensity] });
    } else {
      // scala in mm dalla tibia delle riprese laterali già analizzate
      const shanks = ['side_right', 'side_left'].map((s) => S.results[s]?.body?.shankMm).filter(Number.isFinite);
      res = analyzeFrontal(frames, { shankMm: shanks.length ? shanks.reduce((a, b) => a + b, 0) / shanks.length : null });
    }
    res.frames = frames;
    S.results[k] = res;
    $('pb-' + k).style.width = '100%';
    $('pt-' + k).textContent = 'fatto';
    // fotogrammi chiave
    res.snaps = [];
    const items = sh.view === 'side'
      ? [['maxExt', 'Massima estensione del ginocchio'], ['three', 'Pedivella a ore 3'], ['hipMin', 'Anca più chiusa']]
      : [['mid', 'Traiettoria delle ginocchia']];
    for (const [ev, caption] of items) {
      const i = ev === 'mid' ? Math.min(frames.length - 1, 60) : res.events[ev];
      if (i == null) continue;
      res.snaps.push({ caption, src: await snapshot(v, frames[i].t, (ctx) => (sh.view === 'side' ? drawSagittal(ctx, res, i) : drawFrontal(ctx, res, i))) });
    }
  }
  pose.close();
  keepAwake(false);
  buildReport();
}

function buildReport() {
  const st = settings();
  const views = {};
  for (const k of ORDER) if (S.results[k]) views[k] = S.results[k];
  const rep = combineReport(views, st.profile, st.intensity);
  S.report = {
    date: Date.now(), profile: st.profile, intensity: st.intensity, crank: st.crank,
    saddle: rep.saddle, knee: rep.knee, summary: rep.summary, actions: rep.actions, consistency: rep.consistency,
    views: Object.fromEntries(Object.entries(views).map(([k, r]) => [k, {
      items: rep.evaluations[k].items.map(({ key, label, unit, value, sd, range, status, evidence, hint, err, certain }) => ({ key, label, unit, value, sd, range, status, evidence, hint, err, certain })),
      reliability: (({ key, label, level, summary, coverage, err }) => ({ key, label, level, summary, coverage, kneeErr: err.knee }))(rep.reliability[k]),
      warnings: r.quality.warnings,
      snaps: r.snaps,
      result: r,
    }])),
  };
  renderReport(S.report);
  go('s-results');
}

// ------------------------------------------------------------------ report
const f = (v, d = 0) => (Number.isFinite(v) ? v.toFixed(d) : '–');
const sg = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(0)}`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const TAG = { side_right: 'Lato DX', side_left: 'Lato SX', front: 'Frontale' };
const STATUS = { ok: 'ok', low: 'basso', high: 'alto', info: 'info', na: 'n.d.' };

function renderReport(rep) {
  const nViews = Object.keys(rep.views).length;
  $('summary').innerHTML = `<div><b>${nViews}</b><small>riprese</small></div><div><b style="color:var(--ok)">${rep.summary.ok}</b><small>nel range</small></div><div><b style="color:var(--accent-2)">${rep.summary.toDo}</b><small>da regolare</small></div>`;

  renderReliability(rep);
  const s = rep.saddle;
  if (s && Number.isFinite(s.suggested)) {
    const inRange = s.common && s.common[0] <= 0 && s.common[1] >= 0;
    const unsure = !inRange && s.certain === false;
    // modifica da fare adesso (sessioni salvate prima di questa versione: valore suggerito)
    const mv = Number.isFinite(s.move) ? s.move : s.suggested;
    const dir = inRange
      ? `altezza sella corretta${mv ? ` · per centrarla ${sg(mv)} mm` : ''}`
      : mv ? `${unsure ? 'probabilmente ' : ''}${mv > 0 ? 'alza la sella' : 'abbassa la sella'}${Math.abs(mv) > 10 ? ' (prima 10 mm, poi rifai le riprese)' : ''}` : 'da verificare con gli adesivi';
    $('saddle-card').innerHTML = `<small class="muted">Altezza sella</small>
      <div class="big" style="color:${inRange ? 'var(--ok)' : unsure ? 'var(--warn)' : 'var(--accent-2)'}">${inRange ? '✓' : mv ? sg(mv) + ' mm' : '?'}</div>
      <div>${dir}${s.unc ? ` <span class="muted">· margine ±${s.unc.toFixed(0)} mm</span>` : ''}</div>
      <div class="sides">${Object.entries(rep.knee).map(([k, v]) => `<span>${TAG[k]}: ginocchio ${f(v, 1)}°${Number.isFinite(s.perSide?.[k]) ? `, ${sg(s.perSide[k])} mm` : ''}</span>`).join('')}</div>`;
    $('saddle-card').hidden = false;
  } else $('saddle-card').hidden = true;

  $('actions').innerHTML = rep.actions.map((a) => `<li class="${a.level}"><div class="head"><span class="dot"></span><span class="area">${esc(a.area)}</span>${(a.views || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>${esc(a.text)}</li>`).join('');

  const keys = ORDER.filter((k) => rep.views[k]);
  $('view-tabs').innerHTML = keys.map((k, i) => `<button data-k="${k}" class="${i === 0 ? 'active' : ''}">${TAG[k]}</button>`).join('');
  $('view-tabs').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    $('view-tabs').querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
    renderView(rep, b.dataset.k);
  };
  if (keys.length) renderView(rep, keys[0]);
}

function renderReliability(rep) {
  const vs = Object.entries(rep.views).filter(([, v]) => v.reliability);
  const el = $('reliab-card');
  if (!vs.length) { el.hidden = true; return; }
  el.hidden = false;
  const rank = { alta: 0, 'media-alta': 1, media: 2 };
  const worst = vs.map(([, v]) => v.reliability).sort((a, b) => rank[b.level] - rank[a.level])[0];
  const anyNoMarkers = vs.some(([, v]) => v.reliability.key !== 'markers');
  el.innerHTML = `<h3>Affidabilità delle misure <span class="lvl ${worst.level}">${worst.level}</span></h3>
    ${vs.map(([k, v]) => `<div class="row"><span>${TAG[k]}</span><span>${v.reliability.label}${v.reliability.coverage ? ` · adesivi visti ${Math.round(v.reliability.coverage * 100)}%` : ''} · ginocchio ±${v.reliability.kneeErr}°</span></div>`).join('')}
    <p class="muted">${worst.summary}</p>
    ${anyNoMarkers ? '<p>I valori fuori range ma entro il margine di errore sono indicati come <b>incerti</b> e le relative modifiche come "da verificare". Per misure più precise ripeti le riprese con gli adesivi.</p>' : ''}`;
}

function renderView(rep, k) {
  const vw = rep.views[k];
  const el = $('view-detail');
  const warn = (vw.warnings || []).filter((w) => w.level === 'warn').map((w) => `<div class="warnbox">${esc(w.text)}</div>`).join('');
  const items = vw.items.map((it) => `<div class="metric">
      <span class="name">${esc(it.label)}</span><span class="val">${f(it.value, it.unit === 'mm' || it.unit === 'rpm' ? 0 : 1)}<small> ${it.unit}${it.sd ? ` ±${f(it.sd, 1)}` : ''}</small></span>
      <span class="sub">${it.range ? `obiettivo ${it.range[0]}–${it.range[1]} ${it.unit} · ` : ''}${it.err != null ? `incertezza ±${it.err} ${it.unit} · ` : ''}evidenza ${it.evidence}</span><span class="badge ${it.certain === false && it.status !== 'ok' ? 'uncertain' : it.status}">${STATUS[it.status]}${it.certain === false && it.status !== 'ok' ? ' (incerto)' : ''}</span>
    </div>`).join('');
  const snaps = (vw.snaps || []).map((s) => `<figure><img src="${s.src}" alt="${esc(s.caption)}"><figcaption>${esc(s.caption)}</figcaption></figure>`).join('');
  el.innerHTML = `${warn}<div class="chartbox"><h4>${k === 'front' ? 'Traiettoria delle ginocchia' : 'Flessione del ginocchio nel giro di pedivella'}</h4><canvas id="vchart"></canvas></div>${items}<div class="snaps">${snaps}</div>`;
  const r = vw.result;
  const c = $('vchart');
  if (!r) { c.parentElement.hidden = true; return; }
  requestAnimationFrame(() => {
    if (k === 'front') {
      pathChart(c, [{ pts: r.legs.l.path, color: COLORS.left, label: 'sinistra' }, { pts: r.legs.r.path.map((p) => p && { x: -p.x, y: p.y }), color: COLORS.right, label: 'destra' }], r.unit);
    } else {
      const crank = r.curves.kneeFlex.unit === 'crank';
      lineChart(c, {
        x: r.curves.kneeFlex.x, xLabel: crank ? 'ore' : '% ciclo',
        xTicks: crank ? [0, 90, 180, 270, 360].map((v) => ({ v, t: ['12', '3', '6', '9', '12'][v / 90] })) : null,
        series: [{ y: r.curves.kneeFlex.mean, sd: r.curves.kneeFlex.sd, color: COLORS.leg, label: 'ginocchio' }],
        band: KNEE_TARGET[rep.intensity], yLabel: '°',
      });
    }
  });
}

// ------------------------------------------------------------------ salvataggio, condivisione, esportazione
$('save-btn').addEventListener('click', async () => {
  if (!S.report) return;
  if (S.report.id) { toast('Sessione già salvata.'); return; }
  try {
    const saved = await saveSession(S.report);
    S.report.id = saved.id;
    toast('Sessione salvata sul telefono, con immagini e grafici.');
  } catch { toast('Spazio esaurito: impossibile salvare.'); }
  renderSessions();
});

// PDF: grafici ridisegnati fuori schermo su fondo scuro, poi report impaginato con jsPDF
function chartImage(view, vw, rep) {
  const r = vw.result;
  if (!r) return null;
  const c = document.createElement('canvas');
  c.style.cssText = 'position:fixed;left:-10000px;top:0;width:680px;height:290px';
  document.body.appendChild(c);
  try {
    if (view === 'front') pathChart(c, [{ pts: r.legs.l.path, color: COLORS.left, label: 'sinistra' }, { pts: r.legs.r.path.map((p) => p && { x: -p.x, y: p.y }), color: COLORS.right, label: 'destra' }], r.unit);
    else {
      const crank = r.curves.kneeFlex.unit === 'crank';
      lineChart(c, { x: r.curves.kneeFlex.x, xLabel: crank ? 'ore' : '% ciclo', xTicks: crank ? [0, 90, 180, 270, 360].map((v) => ({ v, t: ['12', '3', '6', '9', '12'][v / 90] })) : null, series: [{ y: r.curves.kneeFlex.mean, sd: r.curves.kneeFlex.sd, color: COLORS.leg, label: 'flessione del ginocchio' }], band: KNEE_TARGET[rep.intensity], yLabel: '°' });
    }
    const out = document.createElement('canvas');
    out.width = c.width; out.height = c.height;
    const o = out.getContext('2d');
    o.fillStyle = '#151922'; o.fillRect(0, 0, out.width, out.height);
    o.drawImage(c, 0, 0);
    return out.toDataURL('image/jpeg', 0.9);
  } finally { c.remove(); }
}
$('pdf-btn').addEventListener('click', async () => {
  if (!S.report) return;
  const btn = $('pdf-btn');
  btn.disabled = true; btn.textContent = 'Creo il PDF…';
  try {
    const rep = S.report;
    const charts = Object.fromEntries(Object.entries(rep.views).map(([k, v]) => [k, chartImage(k, v, rep)]));
    const blob = await buildPdf(rep, { profileLabel: PROFILES[rep.profile]?.label || '', tag: TAG, charts });
    const name = `bikemotion_${new Date(rep.date).toISOString().slice(0, 10)}.pdf`;
    const file = new File([blob], name, { type: 'application/pdf' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'BikeMotion Fit – report' }); } catch { /* annullato */ }
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }
  } catch (e) { toast('PDF non creato: ' + e.message); }
  finally { btn.disabled = false; btn.textContent = 'PDF'; }
});

function reportText(rep) {
  const lines = [`BikeMotion Fit – ${new Date(rep.date).toLocaleString('it-IT')}`, `Disciplina: ${PROFILES[rep.profile]?.label}`];
  if (rep.saddle && Number.isFinite(rep.saddle.suggested)) lines.push(`Sella: ${sg(Number.isFinite(rep.saddle.move) ? rep.saddle.move : rep.saddle.suggested)} mm${rep.saddle.unc ? ` (margine ±${rep.saddle.unc.toFixed(0)} mm)` : ''}`);
  const rels = Object.values(rep.views).map((v) => v.reliability).filter(Boolean);
  if (rels.length) lines.push(`Affidabilità: ${[...new Set(rels.map((r) => r.label.toLowerCase()))].join(', ')}`);
  for (const [k, v] of Object.entries(rep.knee || {})) lines.push(`${TAG[k]}: ginocchio ${f(v, 1)}°`);
  lines.push('', 'Cosa fare:');
  rep.actions.forEach((a, i) => lines.push(`${i + 1}. [${a.area}] ${a.text}`));
  return lines.join('\n');
}
$('share-btn').addEventListener('click', async () => {
  if (!S.report) return;
  const text = reportText(S.report);
  try {
    if (navigator.share) await navigator.share({ title: 'BikeMotion Fit – report', text });
    else { await navigator.clipboard.writeText(text); toast('Report copiato negli appunti.'); }
  } catch { /* annullato */ }
});
$('json-btn').addEventListener('click', () => {
  if (!S.report) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(storableReport(S.report), null, 2)], { type: 'application/json' }));
  a.download = `bikemotion_${new Date(S.report.date).toISOString().slice(0, 10)}.json`;
  a.click();
});
$('redo-btn').addEventListener('click', () => {
  const avail = ORDER;
  const wrap = document.createElement('div');
  wrap.className = 'list';
  wrap.innerHTML = avail.map((k) => `<button class="btn" data-k="${k}">Rifai: ${SHOTS[k].label}</button>`).join('');
  wrap.onclick = async (e) => {
    const k = e.target.dataset?.k; if (!k) return;
    wrap.remove();
    S.redo = k;
    await startShots([k]);
  };
  $('redo-btn').after(wrap);
  $('redo-btn').hidden = true;
});

// ------------------------------------------------------------------ sessioni salvate e confronto
let compareMode = false, comparePick = [];
async function renderSessions() {
  const list = await listSessions();
  const el = $('sessions');
  $('compare-btn').hidden = list.length < 2;
  $('compare-btn').textContent = compareMode ? 'Annulla confronto' : 'Confronta due sessioni';
  $('compare-hint').hidden = !compareMode;
  if (!list.length) { el.innerHTML = '<p class="muted">Nessuna sessione salvata.</p>'; return; }
  el.innerHTML = list.map((s) => `<div class="item${comparePick.includes(s.id) ? ' picked' : ''}" data-id="${s.id}"><div><b>${new Date(s.date).toLocaleDateString('it-IT')} · ${esc(PROFILES[s.profile]?.label || '')}</b><small>${s.saddle && Number.isFinite(s.saddle.suggested) ? `sella ${sg(s.saddle.suggested)} mm · ` : ''}${s.actions.filter((a) => a.level === 'action').length} azioni</small></div>${compareMode ? `<span class="pick">${comparePick.includes(s.id) ? '✓' : ''}</span>` : `<button class="del" data-del="${s.id}" aria-label="Elimina sessione">✕</button>`}</div>`).join('');
  el.onclick = async (e) => {
    const del = e.target.closest('[data-del]');
    if (del) {
      e.stopPropagation();
      if (!confirm('Eliminare questa sessione dal telefono? Non si può annullare.')) return;
      await deleteSession(del.dataset.del); renderSessions(); return;
    }
    const it = e.target.closest('.item'); if (!it) return;
    const s = list.find((x) => x.id === it.dataset.id);
    if (!s) return;
    if (compareMode) {
      comparePick = comparePick.includes(s.id) ? comparePick.filter((x) => x !== s.id) : [...comparePick, s.id].slice(-2);
      if (comparePick.length === 2) {
        const [a, b] = comparePick.map((id) => list.find((x) => x.id === id)).sort((x, y) => x.date - y.date);
        compareMode = false; comparePick = [];
        renderSessions();
        renderCompare(a, b);
        go('s-compare');
        return;
      }
      renderSessions();
      return;
    }
    S.report = s;
    renderReport(s);
    go('s-results');
  };
}
$('compare-btn').addEventListener('click', () => { compareMode = !compareMode; comparePick = []; renderSessions(); });
renderSessions();

function renderCompare(a, b) {
  const c = compareSessions(a, b);
  const d = (t) => new Date(t).toLocaleDateString('it-IT');
  const fmtv = (v, u) => (u === '°' ? `${f(v, 1)}°` : `${f(v, 0)} ${u}`);
  const sd = (v, u) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${f(Math.abs(v), u === 'mm' || u === '%' ? 0 : 1)}`;
  $('cmp-head').innerHTML = `<div><small class="muted">Prima</small><b>${d(a.date)}</b></div><div><small class="muted">Dopo</small><b>${d(b.date)}</b></div>`;
  $('cmp-saddle').innerHTML = c.saddle
    ? `<small class="muted">Sella consigliata</small><div class="big">${sg(c.saddle.a)} → ${sg(c.saddle.b)} mm</div><div class="muted">${Math.abs(c.saddle.b) < Math.abs(c.saddle.a) ? 'più vicina al centro del range' : Math.abs(c.saddle.b) > Math.abs(c.saddle.a) ? 'più lontana dal centro del range' : 'invariata'}</div>`
    : '<small class="muted">Sella</small><div>Confronto non disponibile (servono le riprese laterali in entrambe le sessioni).</div>';
  $('cmp-rows').innerHTML = c.rows.length ? c.rows.map((r) => `<div class="metric">
      <span class="name">${esc(r.label)}</span><span class="val">${fmtv(r.a, r.unit)} → ${fmtv(r.b, r.unit)}</span>
      <span class="sub">variazione ${sd(r.delta, r.unit)} ${r.unit}${r.thr != null ? ` · soglia ±${f(r.thr, 0)} ${r.unit}` : ''}${r.range ? ` · obiettivo ${r.range[0]}–${r.range[1]}` : ''}</span>
      <span class="badge ${r.real == null ? 'na' : r.real ? 'info' : 'uncertain'}">${r.real == null ? 'n.d.' : r.real ? 'cambiato' : 'entro l\'errore'}</span>
    </div>`).join('') : '<p class="muted">Nessuna metrica in comune tra le due sessioni.</p>';
  // curve del ginocchio sovrapposte (lato destro, o sinistro se manca)
  const view = ['side_right', 'side_left'].find((k) => a.views?.[k]?.result?.curves && b.views?.[k]?.result?.curves);
  const box = $('cmp-chart').parentElement;
  box.hidden = !view;
  if (view) {
    $('cmp-chart-title').textContent = `Flessione del ginocchio, ${TAG[view].toLowerCase()}`;
    requestAnimationFrame(() => {
      const ca = a.views[view].result.curves.kneeFlex, cb = b.views[view].result.curves.kneeFlex;
      const crank = cb.unit === 'crank';
      lineChart($('cmp-chart'), { x: cb.x, xLabel: crank ? 'ore' : '% ciclo', xTicks: crank ? [0, 90, 180, 270, 360].map((v) => ({ v, t: ['12', '3', '6', '9', '12'][v / 90] })) : null, series: [{ y: ca.mean, color: '#8b93a3', label: `prima ${d(a.date)}` }, { y: cb.mean, color: COLORS.leg, label: `dopo ${d(b.date)}` }], band: KNEE_TARGET[b.intensity], yLabel: '°' });
    });
  }
  const sameMode = Object.keys(b.views).every((k) => !a.views[k] || a.views[k].reliability?.key === b.views[k].reliability?.key);
  $('cmp-note').textContent = `Una variazione conta come reale solo se supera l'incertezza combinata delle due misure.${sameMode ? '' : ' Attenzione: le due sessioni usano modalità diverse (con e senza adesivi), il confronto è meno preciso.'} Per confronti affidabili rifai le riprese nelle stesse condizioni: stessa bici sui rulli, stessa posizione del telefono, stessa cadenza.`;
}

// ------------------------------------------------------------------ livella
let levelOn = false;
$('level-start').addEventListener('click', async () => {
  if (!(await enableMotion())) { toast('Sensori di movimento non disponibili o permesso negato.'); return; }
  $('level-start').hidden = true;
  if (levelOn) return;
  levelOn = true;
  const tick = () => {
    if (!$('s-level').classList.contains('active')) { requestAnimationFrame(tick); return; }
    const g = S.gravity;
    if (g && g.z != null) {
      const conv = Math.sign(g.z) || 1;
      const gx = g.x * conv, gy = g.y * conv, gz = g.z * conv;
      const lon = Math.atan2(gy, gz) * 180 / Math.PI, side = Math.atan2(gx, gz) * 180 / Math.PI;
      $('lv-long').textContent = `${lon >= 0 ? '+' : ''}${lon.toFixed(1)}°`;
      $('lv-side').textContent = `${side >= 0 ? '+' : ''}${side.toFixed(1)}°`;
      const cl = (v) => Math.max(-100, Math.min(100, v));
      $('bubble-dot').style.transform = `translate(${cl(side * 10)}px, ${cl(-lon * 10)}px)`;
      $('bubble-dot').style.background = Math.abs(lon) < 0.5 && Math.abs(side) < 0.5 ? 'var(--ok)' : 'var(--accent)';
    }
    requestAnimationFrame(tick);
  };
  tick();
});

// ------------------------------------------------------------------ tutorial video
let tutFrom = 's-home';
document.querySelectorAll('[data-tutorial]').forEach((b) => b.addEventListener('click', (e) => {
  e.preventDefault();
  tutFrom = document.querySelector('.screen.active')?.id || 's-home';
  go('s-tutorial');
}));
$('tut-points').innerHTML = TUT_SCENES.filter((x) => x.kind === 'side' || x.kind === 'front')
  .map((x) => `<li><b>${x.title}</b>: ${x.where.toLowerCase()}${x.kind === 'front' ? ' (vista frontale)' : ''}.</li>`).join('');
// voce narrante: legge la didascalia della scena corrente, sincronizzata con il video
let tutScene = -1;
const tv = $('tut-video');
function sceneIdxAt(t) { return TUT_SCENES.findIndex((x) => t >= x.start && t < x.start + x.dur); }
function narrate(force = false) {
  if (!$('tut-voice').checked || tv.paused) return;
  const i = sceneIdxAt(tv.currentTime);
  if (i < 0 || (i === tutScene && !force)) return;
  tutScene = i;
  const sc = TUT_SCENES[i];
  // entrando a metà scena (salto o ripresa) legge solo se resta abbastanza tempo
  if ((tv.currentTime - sc.start) / sc.dur > 0.6) return;
  speakText(sc.caption, 1.08);
}
tv.addEventListener('timeupdate', () => narrate());
tv.addEventListener('play', () => {
  if (sceneIdxAt(tv.currentTime) === tutScene && (speechSynthesis.speaking || speechSynthesis.pending)) return; // già avviata dal pulsante
  tutScene = -1; narrate(true);
});
tv.addEventListener('seeked', () => { tutScene = -1; if (!tv.paused) narrate(true); });
for (const ev of ['pause', 'ended']) tv.addEventListener(ev, () => { stopSpeech(); tutScene = -1; });
$('tut-voice').addEventListener('change', () => {
  if ($('tut-voice').checked) { speakText('Voce narrante attiva'); checkVoices(); } else stopSpeech();
});
// avvio con un solo tocco: su iPhone la voce parte solo se avviata da un gesto dell'utente
$('tut-play-voice').addEventListener('click', async () => {
  $('tut-voice').checked = true;
  checkVoices();
  if (tv.ended || tv.currentTime > tv.duration - 1) tv.currentTime = 0;
  const sc = TUT_SCENES[Math.max(0, sceneIdxAt(tv.currentTime))];
  speakText(sc.caption, 1.08); // prima frase pronunciata dentro il tocco: sblocca la sintesi vocale
  tutScene = TUT_SCENES.indexOf(sc);
  try { await tv.play(); } catch { /* riproduzione bloccata */ }
});
function checkVoices() {
  const note = $('tut-voice-note');
  if (!('speechSynthesis' in window)) { note.textContent = 'Questo browser non supporta la voce narrante: usa i sottotitoli.'; return; }
  setTimeout(() => {
    if (!italianVoice()) note.textContent = 'Il telefono non ha una voce italiana installata: verrà usata la voce predefinita. Su iPhone: Impostazioni › Accessibilità › Contenuto letto › Voci.';
  }, 600);
}
$('tut-back').addEventListener('click', () => { tv.pause(); stopSpeech(); go(tutFrom); });
$('tut-share').addEventListener('click', async () => {
  const url = new URL('tutorial/adesivi.mp4', location.href).href;
  try {
    if (navigator.share) await navigator.share({ title: 'BikeMotion Fit – tutorial adesivi', text: 'Come posizionare gli adesivi per la messa in sella', url });
    else { await navigator.clipboard.writeText(url); toast('Link copiato negli appunti.'); }
  } catch { /* annullato */ }
});

// ------------------------------------------------------------------ PWA
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
if (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone) $('install-hint').hidden = true;

// debug/test: permette di iniettare una sorgente video simulata
if (location.hash === '#debug') window.__bm = { S, startShots, runAnalysis, buildReport };
