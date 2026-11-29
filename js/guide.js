// Guida in tempo reale alla ripresa: valuta gli ultimi secondi di landmark e restituisce
// controlli e un'istruzione prioritaria ("Allontanati", "Ruota il telefono", ...). Nessun DOM.
import { LM, sideIndices, mean, median, findPeaks, savgol, fillGaps, dist } from './geometry.js';

export const SHOTS = {
  side_right: { label: 'Lato destro', short: 'DX', view: 'side', side: 'right', facing: 1, orientation: 'landscape' },
  side_left: { label: 'Lato sinistro', short: 'SX', view: 'side', side: 'left', facing: -1, orientation: 'landscape' },
  front: { label: 'Frontale', short: 'FR', view: 'front', orientation: 'portrait' },
};

const KEY_SIDE = ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle', 'heel', 'foot'];
const VIS = 0.35;

/**
 * buffer: [{ t (s), lm (pixel) | null }] (ultimi ~3 s)
 * ctx: { shot, width, height, level: {roll, pitch}|null, luma: 0..255|null, markers: {seen, expected}|null }
 */
export function evaluateFraming(buffer, ctx) {
  const shot = SHOTS[ctx.shot];
  const W = ctx.width, H = ctx.height;
  const checks = [];
  const add = (id, label, ok, msg, opts = {}) => checks.push({ id, label, ok, msg, required: opts.required ?? true, state: ok === null ? 'unknown' : ok ? 'ok' : 'bad' });
  const now = buffer.length ? buffer[buffer.length - 1].t : 0;
  const recent = buffer.filter((f) => f.t >= now - 3);
  const withLm = recent.filter((f) => f.lm);
  const detRate = recent.length ? withLm.length / recent.length : 0;
  const metrics = { detRate };

  // 1. ciclista rilevato
  const detected = withLm.length >= 5 && detRate >= 0.7;
  add('detect', 'Ciclista', detected, 'Non vedo il ciclista: inquadralo per intero e, se è lontano, avvicinati.');
  // 2. orientamento del telefono
  const landscape = W > H;
  if (shot.orientation === 'landscape') add('orient', 'Orizzontale', landscape, 'Ruota il telefono in orizzontale.');
  else add('orient', 'Verticale', !landscape, 'Per la ripresa frontale tieni il telefono in verticale.', { required: false });

  if (!detected) return finish(checks, metrics);
  const last = withLm[withLm.length - 1].lm;

  // 3. ingombro del corpo (su tutta la finestra: i piedi scendono e salgono)
  const ids = shot.view === 'side'
    ? Object.values(sideIndices(shot.side)).concat([LM.NOSE])
    : [LM.NOSE, LM.L_SHOULDER, LM.R_SHOULDER, LM.L_HIP, LM.R_HIP, LM.L_KNEE, LM.R_KNEE, LM.L_ANKLE, LM.R_ANKLE, LM.L_FOOT, LM.R_FOOT, LM.L_HEEL, LM.R_HEEL];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const f of withLm) for (const i of ids) {
    const p = f.lm[i];
    if (!p || p.v < VIS) continue;
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
  }
  // le punte possono uscire dall'immagine con visibilità bassa: controlla anche i punti non visibili
  for (const f of withLm) for (const i of ids) {
    const p = f.lm[i];
    if (p && (p.x < 0 || p.x > W || p.y < 0 || p.y > H)) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  }
  const m = 0.03;
  const cutL = x0 < W * m, cutR = x1 > W * (1 - m), cutT = y0 < H * m, cutB = y1 > H * (1 - m);
  const hFrac = (y1 - y0) / H, wFrac = (x1 - x0) / W;
  metrics.bbox = { x0: x0 / W, x1: x1 / W, y0: y0 / H, y1: y1 / H };
  let frameMsg = '';
  if ((cutT && cutB) || (cutL && cutR)) frameMsg = 'Allontana il telefono: il ciclista non entra tutto nell\'inquadratura.';
  else if (cutB) frameMsg = 'I piedi escono in basso: abbassa un po\' il telefono o allontanati.';
  else if (cutT) frameMsg = 'La testa esce in alto: alza un po\' il telefono o allontanati.';
  else if (cutL) frameMsg = 'Il ciclista esce a sinistra: sposta il telefono verso sinistra.';
  else if (cutR) frameMsg = 'Il ciclista esce a destra: sposta il telefono verso destra.';
  add('frame', 'Corpo intero', !frameMsg, frameMsg);

  // 4. dimensione
  const big = shot.view === 'side' ? [0.5, 0.94] : [0.55, 0.94];
  const sizeOk = hFrac >= big[0] || wFrac >= 0.8;
  add('size', 'Distanza', sizeOk, `Avvicinati: il ciclista occupa solo il ${Math.round(hFrac * 100)}% dell'altezza (meglio 60–90%).`);

  // 5. lato corretto e direzione (lateral)
  if (shot.view === 'side') {
    const near = sideIndices(shot.side), far = sideIndices(shot.side === 'right' ? 'left' : 'right');
    const fac = mean(withLm.map((f) => (f.lm[near.shoulder] && f.lm[near.hip] ? Math.sign(f.lm[near.shoulder].x - f.lm[near.hip].x) : null)));
    const facingOk = Math.sign(fac) === shot.facing;
    metrics.facing = fac;
    add('side', `Lato ${shot.side === 'right' ? 'destro' : 'sinistro'}`, facingOk,
      `Stai riprendendo il lato ${shot.side === 'right' ? 'sinistro' : 'destro'}: porta il telefono dall'altra parte della bici.`);

    // 6. perpendicolarità: anca e spalla lontane devono sovrapporsi a quelle vicine
    const torso = median(withLm.map((f) => (f.lm[near.hip] && f.lm[near.shoulder] ? dist(f.lm[near.hip], f.lm[near.shoulder]) : null)));
    const off = median(withLm.map((f) => {
      const a = f.lm[near.hip], b = f.lm[far.hip], c = f.lm[near.shoulder], d = f.lm[far.shoulder];
      if (!a || !b || !c || !d) return null;
      return (shot.facing * ((b.x - a.x) + (d.x - c.x))) / 2 / torso;
    }));
    metrics.perpOffset = off;
    const perpOk = !(Math.abs(off) > 0.14);
    add('perp', 'Perpendicolare', perpOk, off < 0
      ? 'La fotocamera guarda la bici di sbieco: spostala verso la ruota anteriore finché anche e spalle si sovrappongono.'
      : 'La fotocamera guarda la bici di sbieco: spostala verso la ruota posteriore finché anche e spalle si sovrappongono.');

    // 7. altezza: con telefono in bolla l'anca dovrebbe stare circa a metà immagine
    const hipY = median(withLm.map((f) => (f.lm[near.hip] ? f.lm[near.hip].y / H : null)));
    metrics.hipY = hipY;
    add('height', 'Altezza', hipY >= 0.3 && hipY <= 0.62, hipY < 0.3 ? 'Il telefono è troppo basso: alzalo circa all\'altezza della sella.' : 'Il telefono è troppo alto: abbassalo circa all\'altezza della sella.');

    // 8. centratura
    const cx = (x0 + x1) / 2 / W;
    add('center', 'Centrato', cx > 0.3 && cx < 0.7, cx <= 0.3 ? 'Sposta il telefono verso sinistra per centrare il ciclista.' : 'Sposta il telefono verso destra per centrare il ciclista.');
  } else {
    const ok = [LM.L_KNEE, LM.R_KNEE, LM.L_ANKLE, LM.R_ANKLE].every((i) => last[i] && last[i].v >= 0.3);
    add('legs', 'Ginocchia visibili', ok, 'Devo vedere entrambe le ginocchia e le caviglie: abbassa il telefono all\'altezza delle ginocchia.');
    const mid = median(withLm.map((f) => (f.lm[LM.L_HIP] && f.lm[LM.R_HIP] ? (f.lm[LM.L_HIP].x + f.lm[LM.R_HIP].x) / 2 / W : null)));
    add('center', 'In asse', mid > 0.42 && mid < 0.58, mid <= 0.42 ? 'Sposta il telefono verso sinistra: deve stare in asse con la bici.' : 'Sposta il telefono verso destra: deve stare in asse con la bici.');
    // simmetria: naso a metà tra le spalle (telefono sull'asse della bici, non di lato)
    const sym = median(withLm.map((f) => {
      const a = f.lm[LM.L_SHOULDER], b = f.lm[LM.R_SHOULDER], n = f.lm[LM.NOSE];
      if (!a || !b || !n) return null;
      const w = Math.abs(a.x - b.x);
      return w > 0 ? (n.x - (a.x + b.x) / 2) / w : null;
    }));
    metrics.symmetry = sym;
    add('perp', 'Frontale', !(Math.abs(sym) > 0.18), 'Il ciclista è ripreso di tre quarti: mettiti esattamente davanti alla bici.');
    const kneeY = median(withLm.map((f) => (f.lm[LM.L_KNEE] && f.lm[LM.R_KNEE] ? (f.lm[LM.L_KNEE].y + f.lm[LM.R_KNEE].y) / 2 / H : null)));
    add('height', 'Altezza', kneeY >= 0.35 && kneeY <= 0.75, kneeY < 0.35 ? 'Telefono troppo basso: portalo all\'altezza delle ginocchia.' : 'Telefono troppo alto: portalo all\'altezza delle ginocchia.', { required: false });
  }

  // 9. livella (sensori del telefono)
  if (ctx.level) {
    const { roll, pitch } = ctx.level;
    let msg = '';
    if (Math.abs(roll) > 2) msg = `Raddrizza il telefono: è inclinato di ${Math.abs(roll).toFixed(0)}°. Allinea la linea gialla.`;
    else if (Math.abs(pitch) > 4) msg = pitch > 0 ? `La fotocamera punta verso il basso di ${pitch.toFixed(0)}°: mettila in verticale.` : `La fotocamera punta verso l'alto di ${(-pitch).toFixed(0)}°: mettila in verticale.`;
    add('level', 'In bolla', !msg, msg);
  } else add('level', 'In bolla', null, '', { required: false });

  // 10. luce
  if (ctx.luma != null) add('light', 'Luce', ctx.luma >= 55 && ctx.luma <= 225, ctx.luma < 55 ? 'Troppo buio: accendi più luci o avvicinale.' : 'Immagine sovraesposta: evita il controluce.');
  // mosso: con poca luce il telefono allunga l'esposizione e il piede (≈ 1,6 m/s a 90 rpm) viene strisciato.
  // Con gli adesivi si misura direttamente: un adesivo mosso è allungato rispetto alla sua larghezza.
  const smear = ctx.markers?.blur;
  if (smear != null || (ctx.luma != null && ctx.luma >= 55)) {
    const blurry = smear != null ? smear > 1.5 : ctx.luma < 85;
    add('sharp', 'Nitidezza', !blurry, smear != null
      ? 'L\'adesivo della pedivella è mosso: aggiungi luce per immagini più nitide.'
      : 'Poca luce: il piede potrebbe venire mosso. Se puoi, aggiungi luce.', { required: false });
  }

  // 11. adesivi
  if (ctx.markers) {
    const { seen, expected } = ctx.markers;
    add('markers', `Adesivi ${seen}/${expected}`, seen >= expected - 1, `Vedo ${seen} adesivi su ${expected}: controlla che siano sul lato verso il telefono e non coperti.`, { required: false });
  }

  // 12. pedalata e cadenza
  const ped = cadenceFrom(withLm, shot);
  metrics.cadence = ped.cadence;
  let pmsg = '';
  if (!ped.cadence) pmsg = 'Inizia a pedalare in modo regolare.';
  else if (ped.cadence < 60) pmsg = `Cadenza ${ped.cadence.toFixed(0)} rpm: pedala un po' più agile (80–95 rpm).`;
  else if (ped.cadence > 115) pmsg = `Cadenza ${ped.cadence.toFixed(0)} rpm: troppo alta, porta la cadenza a 80–95 rpm.`;
  add('pedal', ped.cadence ? `${ped.cadence.toFixed(0)} rpm` : 'Pedalata', !pmsg, pmsg);

  return finish(checks, metrics);
}

function finish(checks, metrics) {
  const failing = checks.filter((c) => c.state === 'bad');
  const blocking = failing.filter((c) => c.required);
  return {
    checks, metrics,
    ready: blocking.length === 0 && checks.some((c) => c.id === 'pedal' && c.state === 'ok'),
    primary: (blocking[0] || failing[0])?.msg || 'Tutto pronto: continua a pedalare.',
  };
}

/** Cadenza dall'oscillazione verticale della caviglia (o del ginocchio in vista frontale). */
export function cadenceFrom(frames, shot) {
  if (frames.length < 15) return { cadence: null };
  const idx = shot.view === 'side' ? sideIndices(shot.side).ankle : LM.R_KNEE;
  const ys = fillGaps(frames.map((f) => (f.lm?.[idx] ? f.lm[idx].y : null)), 4);
  const s = savgol(ys, 5);
  const valid = s.filter((v) => v != null);
  if (valid.length < 15) return { cadence: null };
  const amp = Math.max(...valid) - Math.min(...valid);
  const dt = (frames[frames.length - 1].t - frames[0].t) / (frames.length - 1);
  const pk = findPeaks(s, { minDistance: Math.max(2, Math.round(0.4 / dt)), prominence: amp * 0.35, type: 'max' });
  if (pk.length < 2 || amp < 8) return { cadence: null };
  const periods = [];
  for (let i = 1; i < pk.length; i++) periods.push(frames[pk[i]].t - frames[pk[i - 1]].t);
  return { cadence: 60 / median(periods) };
}

/**
 * Livella dal vettore gravità (DeviceMotion accelerationIncludingGravity) e dall'angolo dello schermo.
 * Ritorna roll (inclinazione dell'orizzonte, °) e pitch (+ = fotocamera verso il basso, °).
 */
export function levelFromGravity(g, screenAngle = 0) {
  if (!g || g.x == null) return null;
  const n = Math.hypot(g.x, g.y, g.z);
  if (n < 5) return null;
  // "alto" atteso nelle coordinate del dispositivo per l'orientamento dello schermo corrente
  const up = { 0: [0, 1], 90: [1, 0], 180: [0, -1], 270: [-1, 0] }[((screenAngle % 360) + 360) % 360] || [0, 1];
  const conv = Math.sign(g.x * up[0] + g.y * up[1]) || 1; // alcuni browser invertono il segno della gravità
  const gx = g.x * conv, gy = g.y * conv, gz = g.z * conv;
  const ang = Math.atan2(gy, gx) * 180 / Math.PI;
  const target = Math.atan2(up[1], up[0]) * 180 / Math.PI;
  let roll = ang - target; while (roll > 180) roll -= 360; while (roll < -180) roll += 360;
  const pitch = Math.asin(Math.max(-1, Math.min(1, gz / n))) * 180 / Math.PI; // schermo verso l'alto → fotocamera verso il basso
  return { roll, pitch };
}

/** Luminosità media da un ImageData ridotto. */
export function lumaOf(img) {
  let s = 0; const d = img.data;
  for (let i = 0; i < d.length; i += 16) s += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  return s / (d.length / 16);
}
