// Wrapper di MediaPipe Pose Landmarker (eseguito interamente nel browser, nessun upload del video).
const VERSION = '0.10.14';
const CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}`;
const MODEL_URL = (m) => `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${m}/float16/1/pose_landmarker_${m}.task`;

let mod = null, fileset = null;

async function loadRuntime() {
  mod = mod || (await import(`${CDN}/vision_bundle.mjs`));
  fileset = fileset || (await mod.FilesetResolver.forVisionTasks(`${CDN}/wasm`));
}

/**
 * Crea un rilevatore indipendente (es. "lite" per la guida live e "full" per l'analisi).
 * Ogni istanza ha i propri timestamp monotoni.
 */
export async function createPose(model = 'full') {
  await loadRuntime();
  const make = (delegate) => mod.PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL_URL(model), delegate },
    runningMode: 'VIDEO', numPoses: 1,
    minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
  });
  let lm, delegate;
  try { lm = await make('GPU'); delegate = 'GPU'; }
  catch (e) { console.warn('GPU non disponibile, uso CPU', e); lm = await make('CPU'); delegate = 'CPU'; }
  let lastTs = 0, offset = 0;
  return {
    model, delegate,
    detect(source, width, height, tMs) {
      let ts = Math.round(offset + tMs);
      if (ts <= lastTs) ts = lastTs + 1;
      lastTs = ts;
      const r = lm.detectForVideo(source, ts);
      const l = r.landmarks?.[0];
      if (!l) return null;
      return l.map((p) => ({ x: p.x * width, y: p.y * height, v: p.visibility ?? 1 }));
    },
    /** Nuova sequenza: evita che il tracking colleghi video diversi. */
    reset() { offset = lastTs + 1000; },
    close() { lm.close(); },
  };
}

// ---- API a istanza singola usata dall'app desktop
let shared = null;
export async function initPose(model = 'full', onStatus = () => {}) {
  if (shared && shared.model === model) return { delegate: shared.delegate };
  onStatus(`Caricamento modello di posa (${model})…`);
  if (shared) shared.close();
  shared = await createPose(model);
  onStatus(`Modello pronto (${model}, ${shared.delegate}).`);
  return { delegate: shared.delegate };
}
export function detect(source, width, height, tMs) {
  if (!shared) throw new Error('Modello non inizializzato');
  return shared.detect(source, width, height, tMs);
}
export function resetTracking() { shared?.reset(); }
